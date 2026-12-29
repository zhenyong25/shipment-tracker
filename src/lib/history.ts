import { lineCbm, UNITS, type CargoLine, type PerUnit } from './cargo'
import { CHARGES } from './charges'
import { FORMS, type Customs, type Goods } from './customs'
import { explain } from './database'
import { FILE_KINDS, type StoredFile } from './files'
import { formatDate, money, type ChargeEntry, type Container, type ReceivedDoc, type SupplierInvoice } from './job'
import { fieldLabel, JOB_TYPES, type JobType } from './jobTypes'
import { findCharge, type SstRates } from './sst'
import type { EInvoice, TaxParty } from './einvoice'
import type { Live } from './live'
import type { Bill, Receipt } from './customers'
import type { PriceLine, Quote } from './quotes'
import type { RecordKind } from './records'
import { SHIPPING_DOCS } from './shippingDocs'
import { supabase } from './supabase'

/** One difference, as the database wrote it down. `from` or `to` is missing when there was nothing. */
export interface Difference { path: string[]; from?: unknown; to?: unknown }
export interface HistoryEntry {
  id: number; at: string; user_id: string | null; user_name: string
  about: 'job' | 'company' | 'staff' | RecordKind; action: 'created' | 'changed' | 'deleted'
  job_id: string | null; job_no: string | null; job_type: JobType | null; changes: Difference[]
}
/** The amounts of a charge, without its price per unit. */
type Amounts = Omit<ChargeEntry, 'per'>
export type Mark = 'add' | 'edit' | 'delete' | 'upload' | 'done' | 'share'
/** One line of the history in words, for example "ETA POD" with "1 Jan 2030 → 3 Jan 2030". */
export interface Line { mark: Mark; text: string; detail?: string }

export const PAGE = 40
const NOT_SET_UP = "The history isn't set up yet. The person who manages this app has to run supabase/schema.sql in Supabase again."

/** Newest first. `before` is the id of the last entry already shown. */
export async function fetchHistory(only: { jobId?: string; userId?: string; jobNo?: string; before?: number } = {}): Promise<HistoryEntry[]> {
  let query = supabase().from('history').select('id, at, user_id, user_name, about, action, job_id, job_no, job_type, changes').order('id', { ascending: false }).limit(PAGE)
  if (only.jobId) query = query.eq('job_id', only.jobId)
  if (only.userId) query = query.eq('user_id', only.userId)
  if (only.jobNo?.trim()) query = query.ilike('job_no', `%${only.jobNo.trim().replace(/[\\%_]/g, '\\$&')}%`)
  if (only.before) query = query.lt('id', only.before)
  const { data, error } = await query
  if (error) throw ['42P01', 'PGRST205'].includes(error.code) ? new Error(NOT_SET_UP) : explain(error)
  return data as HistoryEntry[]
}

const NAMES: Record<string, string> = {
  jobNo: 'Job number', type: 'Kind of job', fxRate: 'USD rate', freeDays: 'Free days', dischargedOn: 'Discharged on', bookingFile: 'Booking file', bookingDate: 'Booking date',
  quoteNo: 'Made from quotation',
  name: 'Name', details: 'Address and contact', payment: 'Payment details', sstNo: 'SST registration number', msic: 'Kind of business',
}
const PRICES: Record<keyof Amounts, string> = { planned: 'planned cost', cost: 'cost', amount: 'selling price', costUsd: 'cost in USD', amountUsd: 'selling price in USD' }
const CONTAINER: Record<string, string> = { seal: 'seal', size: 'size', delivery: 'delivery', advise: 'advise', place: 'place', returned: 'returned empty' }

const CUSTOMS: Record<Exclude<keyof Customs, 'goods'>, string> = {
  form: 'form', station: 'station', declarationNo: 'declaration no', submittedOn: 'submitted on', releasedOn: 'released on', dutyPaidOn: 'duty paid on', receiptNo: 'receipt no', currency: 'currency', rate: 'exchange rate', basis: 'value includes', freight: 'freight', insurance: 'insurance',
}
const GOODS: Record<Exclude<keyof Goods, 'id'>, string> = {
  description: 'description', hsCode: 'HS code', origin: 'origin', quantity: 'quantity', unit: 'unit', value: 'value', duty: 'duty %', excise: 'excise %', tax: 'sales tax %', permit: 'permit needed', agency: 'permit agency', permitNo: 'permit no', permitUntil: 'permit valid until',
}

function show(value: unknown): string {
  if (value === undefined || value === null || value === '') return 'empty'
  if (typeof value === 'number') return value.toLocaleString('en-MY', { maximumFractionDigits: 4 })
  if (typeof value !== 'string') return JSON.stringify(value)
  if (!/^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(value)) return value
  return formatDate(value) + (value.length > 10 ? `, ${value.slice(11)}` : '')
}
const edit = (text: string, from: unknown, to: unknown, print = show): Line => ({ mark: 'edit', text, detail: from === undefined ? print(to) : `${print(from)} → ${print(to)}` })

/** Pairs up what was removed and added, so that an item that changed isn't shown as two. */
function pairs<T>(from: unknown, to: unknown, id: (x: T) => string) {
  const [gone, added] = [(from ?? []) as T[], (to ?? []) as T[]]
  const both = gone.flatMap((a) => { const b = added.find((x) => id(x) === id(a)); return b ? [[a, b] as const] : [] })
  return { gone: gone.filter((a) => !both.some(([x]) => x === a)), added: added.filter((b) => !both.some(([, x]) => x === b)), both }
}
const perText = (v: unknown) => {
  if (!v) return 'none'
  const { unit, plan, sell, usd } = v as PerUnit
  return [plan !== undefined && `cost RM ${money(plan)}`, sell !== undefined && `price ${usd ? 'USD' : 'RM'} ${money(sell)}`].filter(Boolean).join(', ') + ` per ${UNITS[unit]?.short ?? unit}`
}
const cargoText = (l: CargoLine) => [l.packages && `${l.packages} ${(l.packing ?? 'packages').toLowerCase()}`, l.description, l.weight && `${show(l.weight)} kg`, lineCbm(l) && `${show(lineCbm(l))} CBM`].filter(Boolean).join(', ') || 'empty row'
const fileText = (f: StoredFile) => [FILE_KINDS[f.kind]?.label ?? 'PDF', f.refNo].filter(Boolean).join(' ')

function words({ path: [group = '', key = ''], from, to }: Difference, type: JobType): Line[] {
  switch (group) {
    case 'fields': return [edit(fieldLabel(type, key), from, to)]
    case 'steps': case 'docs': {
      const name = group === 'steps' ? JOB_TYPES[type].steps.find((s) => s.id === key)?.label ?? key : key
      if (to === undefined) return [{ mark: 'delete', text: `Unticked “${name}”` }]
      return [from === undefined ? { mark: 'done', text: `Ticked “${name}”`, detail: show(to) } : edit(`Date of “${name}”`, from, to)]
    }
    case 'charges': {
      const label = CHARGES[type].find((c) => c.id === key)?.label ?? key
      const [a, b] = [(from ?? {}) as ChargeEntry, (to ?? {}) as ChargeEntry]
      return [...(Object.keys(PRICES) as (keyof Amounts)[]).filter((k) => a[k] !== b[k]).map((k) => edit(`${label}, ${PRICES[k]}`, a[k], b[k], (v) => (typeof v === 'number' ? money(v) : show(v)))), ...(JSON.stringify(a.per) === JSON.stringify(b.per) ? [] : [edit(`${label}, price per unit`, a.per, b.per, perText)])]
    }
    case 'files': {
      const { gone, added, both } = pairs<StoredFile>(from, to, (f) => f.id)
      return [
        ...added.map((f): Line => ({ mark: 'upload', text: `${FILE_KINDS[f.kind]?.group === 'sent' ? 'Made' : 'Uploaded'} ${fileText(f)}`, detail: f.name })),
        ...gone.map((f): Line => ({ mark: 'delete', text: `Deleted the PDF of ${fileText(f)}`, detail: f.name })),
        ...both.map(([, f]): Line => ({ mark: 'edit', text: `Changed the details of ${fileText(f)}`, detail: f.name })),
      ]
    }
    case 'invoices': {
      const { gone, added, both } = pairs<SupplierInvoice>(from, to, (i) => i.invoiceNo)
      const total = (i: SupplierInvoice) => `RM ${money(i.lines.reduce((n, l) => n + l.myr, 0))}`
      return [
        ...added.map((i): Line => ({ mark: 'add', text: `Added supplier invoice ${i.invoiceNo}`, detail: total(i) })),
        ...gone.map((i): Line => ({ mark: 'delete', text: `Removed supplier invoice ${i.invoiceNo}`, detail: total(i) })),
        ...both.map(([a, b]): Line => a.paidOn === b.paidOn ? { mark: 'edit', text: `Changed supplier invoice ${b.invoiceNo}`, detail: total(a) === total(b) ? undefined : `${total(a)} → ${total(b)}` }
          : b.paidOn ? { mark: 'done', text: `Marked invoice ${b.invoiceNo} as paid`, detail: show(b.paidOn) } : { mark: 'edit', text: `Marked invoice ${b.invoiceNo} as not paid` }),
      ]
    }
    case 'containers': {
      const { gone, added, both } = pairs<Container>(from, to, (c) => c.no)
      return [
        ...added.map((c): Line => ({ mark: 'add', text: `Added container ${c.no || 'without a number'}` })),
        ...gone.map((c): Line => ({ mark: 'delete', text: `Removed container ${c.no || 'without a number'}` })),
        ...both.flatMap(([a, b]) => Object.entries(CONTAINER).filter(([k]) => (a[k as keyof Container] || '') !== (b[k as keyof Container] || '')).map(([k, name]) => edit(`Container ${b.no}, ${name}`, a[k as keyof Container] || undefined, b[k as keyof Container]))),
      ]
    }
    case 'live': {
      const [a, b] = [from, to] as (Live | undefined)[]
      if (!b) return [{ mark: 'delete', text: 'Stopped live tracking', detail: a?.number }]
      if (!a || a.id !== b.id) return [{ mark: 'add', text: 'Started live tracking', detail: b.number }]
      const news = [b.eta !== a.eta && b.eta && `ETA ${show(b.eta)}`, b.etd !== a.etd && b.etd && `ETD ${show(b.etd)}`, JSON.stringify(a.last) !== JSON.stringify(b.last) && b.last && `${b.last.text} on ${show(b.last.on)}`].filter(Boolean)
      return [{ mark: 'edit', text: 'Live tracking brought news from the carrier', detail: news.join(', ') || undefined }]
    }
    case 'tax': return [taxWords(from, to)]
    case 'sstRates': {
      const [a, b] = [from ?? {}, to ?? {}] as SstRates[]
      return Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]).map((k) => edit(`SST on ${findCharge(k)?.label ?? 'a charge'}`, a[k], b[k], (v) => (v === undefined ? 'as usual' : v ? `${v}%` : 'none')))
    }
    case 'receipts': {
      const { gone, added, both } = pairs<Receipt>(from, to, (x) => x.id)
      const text = (x: Receipt) => `RM ${money(x.amount)} on ${show(x.date)}${x.ref ? `, ${x.ref}` : ''}`
      return [...added.map((x): Line => ({ mark: 'add', text: 'Entered a payment from the customer', detail: text(x) })), ...gone.map((x): Line => ({ mark: 'delete', text: 'Removed a payment from the customer', detail: text(x) })), ...both.filter(([a, b]) => JSON.stringify(a) !== JSON.stringify(b)).map(([a, b]) => edit('Payment', a, b, (v) => text(v as Receipt)))]
    }
    case 'bill': return [edit('Billed', from, to, (v) => (v ? `RM ${money((v as Bill).amount)} on ${(v as Bill).no}, ${show((v as Bill).date)}` : 'empty'))]
    case 'einvoice': {
      const [a, b] = [from, to] as (EInvoice | undefined)[]
      if (!b) return [{ mark: 'delete', text: 'Removed the e-invoice', detail: a?.no }]
      const what = b.live ? 'e-invoice' : 'test e-invoice'
      if (b.sentAt !== a?.sentAt) return [{ mark: 'share', text: `Sent the ${what} to LHDN`, detail: `${b.no}, RM ${money(b.amount)}` }]
      if (b.status === a.status) return []
      return [{ mark: b.status === 'Valid' ? 'done' : b.status === 'Cancelled' ? 'delete' : 'edit', detail: b.reason ?? b.errors?.[0] ?? b.no,
        text: { Sending: `Sent the ${what} to LHDN`, Submitted: `LHDN received the ${what}`, Valid: `LHDN approved the ${what}`, Invalid: `LHDN refused the ${what}`, Cancelled: `Cancelled the ${what}` }[b.status] }]
    }
    case 'cargo': {
      const { gone, added, both } = pairs<CargoLine>(from, to, (l) => l.id)
      return [
        ...added.map((l): Line => ({ mark: 'add', text: 'Added cargo', detail: cargoText(l) })), ...gone.map((l): Line => ({ mark: 'delete', text: 'Removed cargo', detail: cargoText(l) })),
        ...both.filter(([a, b]) => JSON.stringify(a) !== JSON.stringify(b)).map(([a, b]) => edit('Cargo', a, b, (v) => cargoText(v as CargoLine))),
      ]
    }
    case 'customs': {
      const [a, b] = [from, to] as (Customs | undefined)[]
      if (!b) return [{ mark: 'delete', text: 'Removed the customs details' }]
      const { gone, added, both } = pairs<Goods>(a?.goods, b.goods, (g) => g.id)
      const name = (g: Goods) => g.description || 'goods without a description'
      const head = Object.entries(CUSTOMS).filter(([k]) => (a?.[k as keyof Customs] ?? '') !== (b[k as keyof Customs] ?? '')).map(([k, label]) => edit(`Customs, ${label}`, a?.[k as keyof Customs], b[k as keyof Customs], (v) => FORMS[v as keyof typeof FORMS] ?? show(v)))
      return [...head, ...added.map((g): Line => ({ mark: 'add', text: 'Added goods for customs', detail: name(g) })), ...gone.map((g): Line => ({ mark: 'delete', text: 'Removed goods from customs', detail: name(g) })),
        ...both.flatMap(([x, y]) => Object.entries(GOODS).filter(([k]) => x[k as keyof Goods] !== y[k as keyof Goods]).map(([k, label]) => edit(`${name(y)}, ${label}`, x[k as keyof Goods], y[k as keyof Goods])))]
    }
    case 'received': {
      const { gone, added } = pairs<ReceivedDoc>(from, to, (d) => `${d.type} ${d.refNo}`)
      const name = (d: ReceivedDoc) => `${SHIPPING_DOCS[d.type] ?? 'document'} ${d.refNo}`.trim()
      return [...added.map((d): Line => ({ mark: 'add', text: `Filled in details from ${name(d)}`, detail: d.fileName })), ...gone.map((d): Line => ({ mark: 'delete', text: `Took ${name(d)} off the list` }))]
    }
    case 'share': {
      if (!to) return [{ mark: 'delete', text: 'Stopped sharing with the customer' }]
      const labels = (x: unknown) => ((x as { files?: { label: string }[] })?.files ?? []).map((f) => f.label).join(', ')
      return [{ mark: 'share', text: from ? 'Changed or renewed the documents shared with the customer' : 'Made a tracking link for the customer', detail: labels(to) || 'No documents' }]
    }
    case 'quoteId': return []
    case 'completed': return to === true ? [{ mark: 'done', text: 'Marked the job completed' }] : from === true ? [{ mark: 'edit', text: 'Reopened the job' }] : []
    default: return [edit(NAMES[group] ?? group, from, to, group === 'type' ? (v) => JOB_TYPES[v as JobType]?.label ?? show(v) : show)]
  }
}

const RECORDS: Record<RecordKind, string> = { quote: 'quotation', rate: 'carrier rate', customer: 'customer' }
const taxWords = (from: unknown, to: unknown) => edit('Tax details', from, to, (v) => Object.values((v ?? {}) as TaxParty).filter(Boolean).join(', ') || 'empty')
const RECORD_NAMES: Record<string, string> = {
  name: 'Name', contact: 'Contact person', email: 'Email', phone: 'Phone', address: 'Address', limit: 'Credit limit', termDays: 'Days to pay',
  no: 'Number', type: 'Kind of job', status: 'Status', date: 'Date', validFrom: 'Valid from', validUntil: 'Valid until', customer: 'Customer', pol: 'From', pod: 'To', carrier: 'Carrier', transit: 'Transit time', description: 'Goods', fxRate: 'USD rate', notes: 'Notes',
}
function recordWords({ path: [key = ''], from, to }: Difference, type: JobType): Line[] {
  if (key === 'lines') {
    const { gone, added, both } = pairs<PriceLine>(from, to, (l) => l.id)
    const name = (l: PriceLine) => l.text || CHARGES[type].find((c) => c.id === l.chargeId)?.label || 'charge'
    const price = (v: unknown) => { const l = v as PriceLine; return `${[l.cost !== undefined && `cost ${l.currency} ${money(l.cost)}`, l.sell !== undefined && `price ${l.currency} ${money(l.sell)}`].filter(Boolean).join(', ') || 'no price'} per ${UNITS[l.unit]?.short ?? l.unit}` }
    return [
      ...added.map((l): Line => ({ mark: 'add', text: `Added ${name(l)}`, detail: price(l) })), ...gone.map((l): Line => ({ mark: 'delete', text: `Removed ${name(l)}`, detail: price(l) })),
      ...both.filter(([a, b]) => JSON.stringify(a) !== JSON.stringify(b)).map(([a, b]) => edit(name(b), a, b, price)),
    ]
  }
  if (key === 'cargo') return [edit('Cargo', from, to, (v) => { const c = (v ?? {}) as Quote['cargo']; return [c.c20 && `${c.c20} × 20'`, c.c40 && `${c.c40} × 40'`, c.packages && `${c.packages} packages`, c.weight && `${show(c.weight)} kg`, c.cbm && `${show(c.cbm)} CBM`].filter(Boolean).join(', ') || 'empty' })]
  if (key === 'tax') return [taxWords(from, to)]
  return [edit(RECORD_NAMES[key] ?? key, from, to, key === 'type' ? (v) => JOB_TYPES[v as JobType]?.label ?? show(v) : show)]
}
const isRecord = (about: HistoryEntry['about']): about is RecordKind => about in RECORDS

/** What one entry says. Uploads and deletions come first, because people look for those. */
export function linesOf(e: HistoryEntry): Line[] {
  const order: Mark[] = ['delete', 'upload', 'share', 'done', 'add', 'edit']
  const type = e.job_type && JOB_TYPES[e.job_type] ? e.job_type : 'transport'
  return e.changes.filter((c) => !(e.about === 'job' && e.action === 'created' && ['jobNo', 'type'].includes(c.path[0]!)))
    .flatMap((c) => (isRecord(e.about) ? recordWords(c, type) : words(c, type))).sort((a, b) => order.indexOf(a.mark) - order.indexOf(b.mark))
}
/** What happened, after the person's name. */
export function headline(e: HistoryEntry): string {
  if (e.about === 'company') return 'changed the letterhead'
  if (isRecord(e.about)) return `${e.action} the ${RECORDS[e.about]}`
  if (e.about === 'staff') return { created: 'gave someone access', changed: 'changed the staff list', deleted: 'removed someone’s access' }[e.action]
  if (e.action === 'changed' && !e.changes.length) return 'made the last change before this history began'
  return { created: 'created the job', changed: 'changed the job', deleted: 'deleted the job' }[e.action]
}

export const dayOf = (at: string) => new Date(at).toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
export const timeOf = (at: string) => new Date(at).toLocaleTimeString('en-MY', { hour: 'numeric', minute: '2-digit' })
