import { customer, invoiceKind, invoiceTotal, nextStep, ourInvoices, round2, sum, toDateString, totals, type Job, type SupplierInvoice } from './job'
import { isImport } from './jobTypes'
import { findPlace } from './ports'
import { lineName } from './ships'
import { isAir } from './voyage'

/** Profit as a share of the selling price, in percent. */
export const margin = (selling: number | null, profit: number | null) => (selling && profit !== null ? (profit / selling) * 100 : null)
export const percent = (n: number | null) => (n === null ? 'None' : `${n.toFixed(1)}%`)

/** The day a shipment counts for: ETA for an import and ETD for an export, or else the day the job was opened. */
export const moneyDate = (j: Job) => ((isImport(j.type) ? j.fields.etaPod : j.fields.etdPol) || toDateString(new Date(j.createdAt))).slice(0, 10)

// Transport and warehouse jobs have no steps to show, but are billed too.
export const billStep = (j: Job) => (isImport(j.type) ? 'im_bill_customer' : 'bill_customer')
export const isBilled = (j: Job) => !!j.steps[billStep(j)] || !!j.fields.invoiceNo
/** Everything is done except billing the customer. */
export const isReadyToBill = (j: Job) => !isBilled(j) && (j.completed || nextStep(j)?.id === billStep(j))

export interface JobMoney {
  job: Job; date: string; customer: string; billed: boolean; estimated: number
  /** In MYR at the job's own rate, or null while that rate is missing. */
  selling: number | null; cost: number | null; profit: number | null; margin: number | null
  /**
   * counted: has a selling price, so it has a profit. unpriced: only costs so far, which isn't a loss yet.
   * rate: has USD entries but no rate. empty: nothing entered.
   */
  state: 'counted' | 'unpriced' | 'rate' | 'empty'
}
export function moneyOf(job: Job): JobMoney {
  const t = totals(job)
  const state = t.selling === null ? 'rate' : t.selling ? 'counted' : t.totalCost ? 'unpriced' : 'empty'
  const counted = state === 'counted'
  return {
    job, state, date: moneyDate(job), customer: customer(job), billed: isBilled(job), estimated: t.estimated,
    selling: t.selling, cost: t.totalCost, profit: counted ? t.profit : null, margin: counted ? margin(t.selling, t.profit) : null,
  }
}

export interface Summary { jobs: number; selling: number; cost: number; profit: number; margin: number | null; billed: number }
/** Adds up the jobs that have a selling price. */
export function summary(rows: JobMoney[]): Summary {
  const counted = rows.filter((r) => r.state === 'counted')
  const [selling, cost] = [sum(counted.map((r) => r.selling!)), sum(counted.map((r) => r.cost!))]
  const profit = round2(selling - cost)
  return { jobs: counted.length, selling, cost, profit, margin: margin(selling, profit), billed: sum(counted.filter((r) => r.billed).map((r) => r.selling!)) }
}

export type GroupBy = 'customer' | 'carrier' | 'lane'
/** Companies are written in many ways: "ABC SDN. BHD." and "Abc Sdn Bhd" are the same one. */
export const plain = (s: string) => s.toUpperCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

function groupName({ job, customer: name }: JobMoney, by: GroupBy): string {
  if (by === 'customer') return name || 'Customer not set'
  if (by === 'carrier') {
    const text = job.fields.carrier || job.invoices.find((i) => invoiceKind(i) === 'carrier' && i.supplier)?.supplier || ''
    return (!isAir(job) && lineName(text)) || text || 'Carrier not set'
  }
  const place = (key: string) => findPlace(job.fields[key], isAir(job))?.name ?? job.fields[key]
  const [from, to] = [place('pol'), place('pod')]
  return from && to ? `${from} → ${to}` : 'Route not set'
}

export interface Group extends Summary { name: string }
/** Most profitable first. */
export function breakdown(rows: JobMoney[], by: GroupBy): Group[] {
  const groups = new Map<string, { name: string; rows: JobMoney[] }>()
  for (const row of rows.filter((r) => r.state === 'counted')) {
    const name = groupName(row, by)
    const group = groups.get(plain(name)) ?? { name, rows: [] }
    group.rows.push(row)
    groups.set(plain(name), group)
  }
  return [...groups.values()].map((g) => ({ name: g.name, ...summary(g.rows) })).sort((a, b) => b.profit - a.profit)
}

export interface ToPay { job: Job; invoice: SupplierInvoice; total: number }
/** Supplier invoices that we still have to pay, oldest first. */
export const toPay = (jobs: Job[]): ToPay[] =>
  jobs.flatMap((job) => ourInvoices(job).filter((i) => !i.paidOn).map((invoice) => ({ job, invoice, total: invoiceTotal(invoice) })))
    .sort((a, b) => (a.invoice.date || '9').localeCompare(b.invoice.date || '9'))

/** Whole days from a date until today. */
export const daysSince = (date: string, now = new Date()) => Math.round((Date.parse(toDateString(now)) - Date.parse(date.slice(0, 10))) / 86_400_000)

/** The month before one written as 2026-01. */
export function monthBefore(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return m === 1 ? `${y! - 1}-12` : `${y}-${String(m! - 1).padStart(2, '0')}`
}
export const monthName = (month: string) => new Date(`${month}-01T00:00`).toLocaleDateString('en-MY', { month: 'long', year: 'numeric' })
