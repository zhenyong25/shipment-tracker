import { CHARGES } from './charges'
import type { StoredFile } from './files'
import type { ShippingDocType } from './shippingDocs'
import { isImport, JOB_TYPES, type InvoiceKind, type JobType } from './jobTypes'

export interface Container { no: string; seal?: string; delivery: string; advise: string; place: string }
export interface ChargeEntry { cost?: number; amount?: number; costUsd?: number; amountUsd?: number }

export interface InvoiceLine {
  name: string
  currency: string
  rate: number
  /** Amount in the original currency, when that is not MYR. */
  foreign: number | null
  /** MYR including SST. */
  myr: number
  chargeId: string
}
export interface SupplierInvoice {
  /** Missing on invoices saved before haulier and agent invoices were added. Those are all from carriers. */
  kind?: InvoiceKind
  supplier?: string
  invoiceNo: string
  date: string
  /** The customer settles this one with the supplier, so it is not a cost of this job. */
  paidByCustomer?: boolean
  /** Empty when the invoice was typed in. */
  fileName: string
  lines: InvoiceLine[]
}
export interface ReceivedDoc { type: ShippingDocType; refNo: string; fileName: string; /** When it was added. */ date: string; /** The document's own date. Missing on documents added before this was kept. */ docDate?: string }

export const invoiceKind = (i: SupplierInvoice): InvoiceKind => i.kind ?? 'carrier'

export interface Job {
  id: string
  jobNo: string
  type: JobType
  createdAt: string
  updatedAt: string
  completed: boolean
  fields: Record<string, string>
  containers: Container[]
  /** Step or document id, and its date: that of the document behind it, or else the day it was ticked. */
  steps: Record<string, string>
  docs: Record<string, string>
  charges: Record<string, ChargeEntry>
  fxRate?: number
  invoices: SupplierInvoice[]
  bookingFile?: string
  bookingDate?: string
  received?: ReceivedDoc[]
  /** PDFs in the file storage. */
  files?: StoredFile[]
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const sum = (ns: number[]) => round2(ns.reduce((a, b) => a + b, 0))

export function toDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** The date of the document behind a step, or empty when there is none. With several documents, the latest. */
export function documentDate(j: Job, step: string): string {
  const latest = (dates: (string | undefined)[]) => dates.filter((d) => !!d).sort().at(-1) ?? ''
  const received = (...types: ShippingDocType[]) => latest((j.received ?? []).filter((d) => types.includes(d.type)).map((d) => d.docDate))
  const invoiced = (kind: InvoiceKind) => latest(j.invoices.filter((i) => invoiceKind(i) === kind).map((i) => i.date))
  switch (step) {
    case 'booking': case 'job_sheet': return j.bookingDate || invoiced('carrier') || (step === 'booking' ? invoiced('haulier') : '')
    case 'im_bl': return received('bl')
    case 'im_job_sheet': return received('bl') || j.bookingDate || ''
    case 'im_noa': case 'im_eta': return received('noa')
    case 'im_inv_pkl': return received('commercial_invoice', 'packing_list')
    case 'carrier_invoice': return invoiced('carrier')
    case 'haulier': case 'haulier_invoice': case 'im_transport': case 'im_transport_invoice': return invoiced('haulier')
    case 'im_agent_invoice': return invoiced('agent')
    default: return ''
  }
}

export function newJob(type: JobType, jobNo: string, now = new Date()): Job {
  return {
    id: crypto.randomUUID(), jobNo, type, createdAt: now.toISOString(), updatedAt: now.toISOString(), completed: false,
    fields: {}, containers: [], steps: {}, docs: {}, charges: {}, invoices: [],
  }
}

/** Who the job is for: the consignee of an import, or the shipper of anything else, unless someone else is billed. */
export const customer = (j: Job) => j.fields.billTo || (isImport(j.type) && j.fields.consignee) || j.fields.shipper || ''
export const docKey = (doc: string, party: string) => (party ? `${party}: ${doc}` : doc)

/** The first step not ticked. A missing quotation doesn't hold up a job that is already booked. */
export const nextStep = (j: Job) =>
  JOB_TYPES[j.type].steps.find((s) => !j.steps[s.id] && !(s.id === 'quotation' && j.steps.booking))

export function progressLabel(j: Job): string {
  if (j.completed) return 'Completed'
  if (!JOB_TYPES[j.type].steps.length) return 'Open'
  return nextStep(j)?.label ?? 'All steps done'
}

export const WARNING_DAYS = 3
/** The document that is running late: the SI for an export, or the K1 for an import. Empty when nothing is. */
export function dueLabel(j: Job, now = new Date()): '' | 'SI due' | 'K1 due' {
  const [step, deadline, label] = isImport(j.type)
    ? (['im_k1', j.fields.etaPod, 'K1 due'] as const)
    : (['si', j.fields.siCutoff || j.fields.etdPol, 'SI due'] as const)
  if (!deadline || j.completed || j.steps[step] || !JOB_TYPES[j.type].steps.some((s) => s.id === step)) return ''
  const limit = new Date(now)
  limit.setDate(limit.getDate() + WARNING_DAYS)
  return deadline.slice(0, 10) <= toDateString(limit) ? label : ''
}

export function matches(j: Job, query: string): boolean {
  const q = query.trim().toLowerCase()
  return [j.jobNo, ...Object.values(j.fields), ...j.containers.flatMap((c) => [c.no, c.seal ?? '']), ...j.invoices.map((i) => i.invoiceNo)].some((v) =>
    v.toLowerCase().includes(q),
  )
}

export const invoiceTotal = (inv: SupplierInvoice) => sum(inv.lines.map((l) => l.myr))
export const ourInvoices = (j: Job) => j.invoices.filter((i) => !i.paidByCustomer)
export const invoiceLinesFor = (j: Job, chargeId: string) =>
  ourInvoices(j).flatMap((inv) => inv.lines.filter((l) => l.chargeId === chargeId).map((line) => ({ ...line, invoiceNo: inv.invoiceNo })))

export interface Totals { cost: number; amount: number; costUsd: number; amountUsd: number; profit: number | null }

/** Profit is in MYR, or null while there are USD entries but no exchange rate. */
export function totals(j: Job): Totals {
  const entries = CHARGES[j.type].map((c) => j.charges[c.id] ?? {})
  const cost = sum([...entries.map((e) => e.cost ?? 0), ...ourInvoices(j).map(invoiceTotal)])
  const amount = sum(entries.map((e) => e.amount ?? 0))
  const costUsd = sum(entries.map((e) => e.costUsd ?? 0))
  const amountUsd = sum(entries.map((e) => e.amountUsd ?? 0))
  const hasUsd = costUsd !== 0 || amountUsd !== 0
  const profit = hasUsd && !j.fxRate ? null : round2(amount - cost + (amountUsd - costUsd) * (j.fxRate ?? 0))
  return { cost, amount, costUsd, amountUsd, profit }
}

export const money = (n: number) => n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const formatDate = (date?: string) =>
  date ? new Date(`${date.slice(0, 10)}T00:00`).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set'
