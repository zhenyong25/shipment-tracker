import { CHARGES } from './charges'
import type { FileKind } from './files'
import { freeFrom, freeTimes, hasFreeTime } from './freeTime'
import { customer, formatDate, money, round2, sum, toDateString, type Job } from './job'
import { isImport } from './jobTypes'
import { billStep } from './money'
import { findCharge, sstTotal, usualRate, type SstRates } from './sst'
import { hasVoyage, isAir } from './voyage'

/** The documents the app can write for a job. */
export type OutgoingKind = 'arrival' | 'si' | 'invoice'
export const OUTGOING: Record<OutgoingKind, { label: string; title: string; file: FileKind; /** The step that is done once it is sent. */ step?: (j: Job) => string; stepLabel?: string }> = {
  arrival: { label: 'Notice of arrival', title: 'NOTICE OF ARRIVAL', file: 'sent_arrival' },
  si: { label: 'Shipping instruction', title: 'SHIPPING INSTRUCTION', file: 'sent_si', step: () => 'si', stepLabel: 'Prepare SI' },
  invoice: { label: 'Customer invoice', title: 'INVOICE', file: 'sent_invoice', step: billStep, stepLabel: 'Bill customer' },
}
export const outgoingFor = (j: Job): OutgoingKind[] => [...(hasVoyage(j) ? [isImport(j.type) ? 'arrival' as const : 'si' as const] : []), 'invoice']

export interface Line { text: string; amount: number; /** SST in percent. */ rate?: number; chargeId?: string }
export interface Draft {
  /** Quotations come before there is a job. */
  kind: OutgoingKind | 'quotation'
  number: string
  date: string
  to: string
  /** Label and value. Rows without a value are left out of the PDF. */
  rows: { label: string; value: string }[]
  containers: { no: string; seal: string }[]
  /** What an invoice charges, in MYR. */
  lines: Line[]
  notes: string
}

/** The selling prices of the costing sheet. USD ones are converted at the rate of the job. */
export function invoiceLines(j: Job): Line[] {
  return CHARGES[j.type].flatMap((c) => {
    const { amount, amountUsd } = j.charges[c.id] ?? {}
    return [
      ...(amount ? [{ text: c.label, amount: round2(amount), chargeId: c.id }] : []),
      ...(amountUsd && j.fxRate ? [{ text: `${c.label} (USD ${money(amountUsd)} x ${j.fxRate})`, amount: round2(amountUsd * j.fxRate), chargeId: c.id }] : []),
    ]
  })
}
/** Fills in the SST of each charge. Without an SST number the company can't charge it. */
export function rateLines(lines: Line[], company: { sstNo?: string; sstRates?: SstRates }) {
  for (const l of lines) {
    const charge = findCharge(l.chargeId)
    const rate = company.sstNo?.trim() && charge ? usualRate(charge, company.sstRates) : 0
    if (rate === undefined) delete l.rate
    else l.rate = rate
  }
}
/** Why this document can't be made yet, or empty. */
export function blocker(kind: OutgoingKind, j: Job): string {
  if (kind !== 'invoice') return ''
  if (!j.fxRate && Object.values(j.charges).some((c) => c.amountUsd)) return 'This job has selling prices in USD, but no USD rate.'
  return invoiceLines(j).length ? '' : 'This job has no selling prices yet.'
}
export const draftTotal = (d: Draft) => round2(sum(d.lines.map((l) => l.amount)) + sstTotal(d.lines))

export function draft(kind: OutgoingKind, j: Job, now = new Date()): Draft {
  const f = (id: string) => j.fields[id] ?? ''
  const date = (id: string) => (f(id) ? formatDate(f(id).slice(0, 10)) : '')
  const row = (label: string, value: string) => ({ label, value })
  const [bl, house] = isAir(j) ? ['MAWB no', 'HAWB no'] : ['MBL no', 'HBL no']
  const voyage = [row(isAir(j) ? 'Flight' : 'Vessel / voyage', f('vessel')), row('From', f('pol')), row('To', f('pod')), row('ETD', date('etdPol')), row('ETA', date('etaPod'))]
  const cargo = [row('Description', f('description')), row('Volume', f('volume')), row('Packages', f('packages')), row('Gross weight', f('weight')), row('Measurement', f('measurement'))]
  const base = { kind, date: toDateString(now), containers: j.containers.filter((c) => c.no).map((c) => ({ no: c.no, seal: c.seal ?? '' })), lines: [] }
  if (kind === 'arrival') {
    const last = hasFreeTime(j) && freeTimes(j, now)[0]?.last
    return {
      ...base, number: j.jobNo, to: f('consignee') || customer(j),
      rows: [row(bl, f('mblNo')), row(house, f('hblNo')), ...voyage, row('Shipper', f('shipper')), row('SCN', f('scn')), ...cargo, row('Last free day', last ? `${formatDate(last)}${j.dischargedOn ? '' : ' (from the ETA)'}` : '')],
      notes: `Your shipment is due ${freeFrom(j) ? `on ${formatDate(freeFrom(j))}` : 'soon'}. The date can still change. Please send us the original BL or telex release, commercial invoice and packing list, so that customs clearance isn't delayed.`,
    }
  }
  if (kind === 'si') {
    return {
      ...base, number: f('bookingNo') || j.jobNo, to: f('carrier'),
      rows: [row('Booking no', f('bookingNo')), row('Our reference', j.jobNo), row('Shipper', f('shipper') || f('billTo')), row('Consignee', f('consignee')), row('Notify party', ''), ...voyage.slice(0, 4), row('Marks and numbers', ''), ...cargo, row('Freight term', f('freightTerm'))],
      notes: 'Please send us the draft BL to check before you issue it.',
    }
  }
  return {
    ...base, number: f('invoiceNo') || `INV-${j.jobNo}`, to: customer(j), containers: [], lines: invoiceLines(j),
    rows: [row('Job no', j.jobNo), f('mblNo') ? row(bl, f('mblNo')) : row('Booking no', f('bookingNo')), row(house, f('hblNo')), ...(hasVoyage(j) ? voyage : [row('From', f('pol')), row('To', f('pod'))]), row('Containers', j.containers.map((c) => c.no).filter(Boolean).join(', '))],
    notes: '',
  }
}

/** Letters the built-in PDF fonts can't print, such as Chinese. */
export function unprintable(d: Draft, ...more: string[]): string {
  const all = [d.number, d.to, d.notes, ...d.rows.map((r) => r.value), ...d.containers.flatMap((c) => [c.no, c.seal]), ...d.lines.map((l) => l.text), ...more].join('')
  return [...new Set([...tidy(all)].filter((c) => c.charCodeAt(0) > 255))].join('')
}
/** Swaps typographic characters for ones that every PDF font has. */
export const tidy = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/\u2192/g, 'to').replace(/[\u00a0\u202f]/g, ' ')
