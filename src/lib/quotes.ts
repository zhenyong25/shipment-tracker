import { cargoToSheet, quantityOf, UNITS, withChargeable, type Cargo, type PerUnit, type Unit } from './cargo'
import { CHARGES } from './charges'
import { formatDate, money, round2, sum, toDateString, type Job } from './job'
import { JOB_TYPES, type JobType } from './jobTypes'
import type { Draft } from './outgoing'
import { findPlace } from './ports'

export type Currency = 'RM' | 'USD'
/** One charge. The cost and the price are of one unit, both in the same currency. */
export interface PriceLine { id: string; chargeId: string; /** Said instead of the charge's own name. */ text?: string; unit: Unit; cost?: number; sell?: number; currency: Currency }

/** What a carrier or agent charges on a route, saved to quote from. */
export interface Rate {
  id: string; type: JobType; carrier: string; pol: string; pod: string; validFrom?: string; validUntil?: string; transit?: string; notes?: string
  lines: PriceLine[]; createdBy?: string; updatedBy?: string
}
export interface QuoteCargo extends Cargo { c20?: number; c40?: number }
export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'declined'
export interface Quote {
  id: string; no: string; type: JobType; status: QuoteStatus; date: string; validUntil?: string
  customer: string; pol: string; pod: string; carrier?: string; transit?: string; description?: string
  cargo: QuoteCargo; fxRate?: number; lines: PriceLine[]; notes?: string
  createdBy?: string; updatedBy?: string
}

export const TERMS = 'Rates depend on space and equipment, and can change if the carrier changes its charges. SST, customs duty and tax are not included unless listed.'
const inDays = (n: number, now: Date) => toDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n))

/** For example QT-2612-001. */
export function nextQuoteNo(quotes: Quote[], now = new Date()): string {
  const start = `QT-${toDateString(now).slice(2, 7).replace('-', '')}-`
  const used = quotes.filter((q) => q.no.startsWith(start)).map((q) => Number(q.no.slice(start.length)) || 0)
  return start + String(Math.max(0, ...used) + 1).padStart(3, '0')
}
export const newQuote = (quotes: Quote[], now = new Date()): Quote => ({
  id: crypto.randomUUID(), no: nextQuoteNo(quotes, now), type: 'sea_export', status: 'draft', date: toDateString(now), validUntil: inDays(14, now), customer: '', pol: '', pod: '', cargo: {}, lines: [], notes: TERMS,
})
export const newRate = (): Rate => ({ id: crypto.randomUUID(), type: 'sea_export', carrier: '', pol: '', pod: '', lines: [] })
export const newLine = (type: JobType, unit: Unit = 'shipment'): PriceLine => ({ id: crypto.randomUUID(), chargeId: CHARGES[type][0]!.id, unit, currency: 'RM' })

export const isExpired = (x: { validUntil?: string }, now = new Date()) => !!x.validUntil && x.validUntil < toDateString(now)
/** A quotation that still waits for an answer after its last day. */
export const quoteState = (q: Quote, now = new Date()): QuoteStatus | 'expired' => (q.status === 'sent' && isExpired(q, now) ? 'expired' : q.status)
export const chargeName = (type: JobType, l: PriceLine) => l.text?.trim() || CHARGES[type].find((c) => c.id === l.chargeId)?.label || 'Charge'

export const quoteQuantity = ({ cargo: { c20, c40, ...cargo } }: Pick<Quote, 'cargo'>, unit: Unit) =>
  quantityOf(unit, withChargeable(cargo), { all: c20 || c40 ? (c20 ?? 0) + (c40 ?? 0) : undefined, c20, c40 })

/** In RM, or undefined while the number of units, the price or the USD rate isn't known. */
export function lineTotal(q: Pick<Quote, 'cargo' | 'fxRate'>, l: PriceLine, of: 'cost' | 'sell'): number | undefined {
  const [n, price, rate] = [quoteQuantity(q, l.unit), l[of], l.currency === 'USD' ? q.fxRate : 1]
  return n === undefined || price === undefined || !rate ? undefined : round2(n * price * rate)
}
export interface QuoteTotals { cost: number; sell: number; profit: number; /** Costs that aren't filled in, so the profit isn't certain. */ noCost: number }
export function quoteTotals(q: Quote): QuoteTotals {
  const of = (k: 'cost' | 'sell') => q.lines.map((l) => lineTotal(q, l, k))
  const add = (ns: (number | undefined)[]) => sum(ns.map((n) => n ?? 0))
  const [cost, sell] = [of('cost'), of('sell')]
  return { cost: add(cost), sell: add(sell), profit: round2(add(sell) - add(cost)), noCost: cost.filter((n) => n === undefined).length }
}
/** Why it can't be sent yet, or empty. */
export function quoteProblem(q: Quote): string {
  if (!q.customer.trim()) return 'Enter the customer.'
  if (!q.lines.length) return 'Add at least one charge.'
  if (q.lines.some((l) => l.currency === 'USD') && !q.fxRate) return 'Enter the USD rate.'
  const odd = q.lines.find((l) => quoteQuantity(q, l.unit) === undefined)
  if (odd) return `Enter the cargo: ${chargeName(q.type, odd)} is per ${UNITS[odd.unit].short}.`
  const free = q.lines.find((l) => l.sell === undefined)
  return free ? `Enter a selling price for ${chargeName(q.type, free)}.` : ''
}

const samePlace = (a: string, b: string, air: boolean) => {
  const [x, y] = [findPlace(a, air)?.name ?? a, findPlace(b, air)?.name ?? b].map((s) => s.trim().toLowerCase())
  return !!x && x === y
}
/** The saved rates that fit, cheapest first. Without all prices worked out, a rate goes last. */
export function ratesFor(q: Quote, rates: Rate[]): { rate: Rate; cost: number | undefined }[] {
  const air = q.type.startsWith('air')
  return rates
    .filter((r) => r.type === q.type && samePlace(r.pol, q.pol, air) && samePlace(r.pod, q.pod, air) && (!r.validUntil || r.validUntil >= q.date) && (!r.validFrom || r.validFrom <= q.date))
    .map((rate) => {
      const costs = rate.lines.map((l) => lineTotal(q, l, 'cost'))
      return { rate, cost: costs.includes(undefined) ? undefined : sum(costs as number[]) }
    })
    .sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity) || a.rate.carrier.localeCompare(b.rate.carrier))
}
/** Takes over a rate. Charges added by hand stay. */
export function applyRate(q: Quote, r: Rate) {
  q.carrier = r.carrier
  if (r.transit) q.transit = r.transit
  const taken = (l: PriceLine) => r.lines.some((x) => x.chargeId === l.chargeId && x.unit === l.unit)
  q.lines = [...r.lines.map((l) => ({ ...l, id: crypto.randomUUID(), sell: undefined })), ...q.lines.filter((l) => !taken(l))]
}
/** Sets each price to its cost plus a percentage of the cost. */
export function addMarkup(q: Quote, percent: number) {
  for (const l of q.lines) if (l.cost !== undefined) l.sell = round2(l.cost * (1 + percent / 100))
}

const plus = (a: number | undefined, b: number) => round2((a ?? 0) + b)
/** Fills a new job with what was quoted. The prices keep following the cargo where each charge has one line. */
export function quoteToJob(q: Quote, j: Job) {
  const f = j.fields
  for (const [k, v] of Object.entries({ billTo: q.customer, pol: q.pol, pod: q.pod, carrier: q.carrier, description: q.description })) if (v?.trim()) f[k] = v.trim()
  const { c20 = 0, c40 = 0, ...cargo } = q.cargo
  if (c20 || c40) {
    f.volume = [c20 && `${c20} x 20'`, c40 && `${c40} x 40'`].filter(Boolean).join(', ')
    if (JOB_TYPES[q.type].containerPlace) j.containers = Array.from({ length: c20 + c40 }, () => ({ no: '', seal: '', delivery: '', advise: '', place: '' }))
  }
  if (Object.values(cargo).some((n) => n !== undefined)) {
    j.cargo = [{ id: q.id, ...(q.description && { description: q.description }), ...cargo }]
    cargoToSheet(j)
  }
  if (q.fxRate) j.fxRate = q.fxRate
  j.quoteId = q.id
  j.quoteNo = q.no
  if (JOB_TYPES[q.type].steps.some((s) => s.id === 'quotation')) j.steps.quotation = q.date
  const usdColumn = JOB_TYPES[q.type].usd
  for (const l of q.lines) {
    const inUsd = l.currency === 'USD'
    const usd = inUsd && usdColumn
    const alone = q.lines.filter((x) => x.chargeId === l.chargeId).length === 1
    const rate = inUsd ? (q.fxRate ?? 0) : 1
    const entry = (j.charges[l.chargeId] ??= {})
    if (alone) {
      const per: PerUnit = { unit: l.unit }
      if (l.cost !== undefined) per.plan = Math.round(l.cost * rate * 1e4) / 1e4
      if (l.sell !== undefined) per.sell = usd ? l.sell : Math.round(l.sell * rate * 1e4) / 1e4
      if (usd) per.usd = true
      entry.per = per
      continue
    }
    const [cost, sell] = [lineTotal(q, l, 'cost'), lineTotal(q, l, 'sell')]
    if (cost !== undefined) entry.planned = plus(entry.planned, cost)
    if (sell !== undefined) {
      if (usd) entry.amountUsd = plus(entry.amountUsd, (quoteQuantity(q, l.unit) ?? 0) * l.sell!)
      else entry.amount = plus(entry.amount, sell)
    }
  }
}

const count = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 })
/** What the customer sees. Costs are never on it. */
export function quoteDraft(q: Quote): Draft {
  const row = (label: string, value = '') => ({ label, value })
  const { c20, c40, packages, weight, cbm } = q.cargo
  const chargeable = q.type.startsWith('air') ? withChargeable({ weight, cbm }).chargeable : undefined
  return {
    kind: 'quotation', number: q.no, date: q.date, to: q.customer, containers: [], sst: '', notes: q.notes ?? '',
    rows: [
      row('Service', JOB_TYPES[q.type].label), row('Valid until', q.validUntil ? formatDate(q.validUntil) : ''), row('From', q.pol), row('To', q.pod), row('Carrier', q.carrier), row('Transit time', q.transit), row('Goods', q.description),
      row('Containers', [c20 && `${c20} x 20'`, c40 && `${c40} x 40'`].filter(Boolean).join(', ')), row('Packages', packages ? count(packages) : ''), row('Gross weight', weight ? `${count(weight)} kg` : ''), row('Volume', cbm ? `${count(cbm)} CBM` : ''), row('Chargeable weight', chargeable ? `${count(chargeable)} kg` : ''),
    ],
    lines: q.lines.filter((l) => l.sell !== undefined).map((l) => {
      const n = quoteQuantity(q, l.unit) ?? 0
      const each = `${l.currency} ${money(l.sell!)}`
      const how = l.unit === 'shipment' ? (l.currency === 'USD' ? `${each} per shipment` : '') : `${count(n)} x ${each} per ${UNITS[l.unit].short}`
      return { text: [chargeName(q.type, l), how && `${how}${l.currency === 'USD' ? `, at RM ${q.fxRate} to USD 1` : ''}`].filter(Boolean).join('\n'), amount: lineTotal(q, l, 'sell') ?? 0 }
    }),
  }
}
