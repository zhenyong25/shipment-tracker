import { CHARGES } from './charges'
import type { Job } from './job'
import { isImport, type JobType } from './jobTypes'
import { round2 } from './round'

export type CustomsForm = 'K1' | 'K2' | 'K3' | 'K8' | 'K9'
export const FORMS: Record<CustomsForm, string> = {
  K1: 'K1, import', K2: 'K2, export', K3: 'K3, between Peninsular Malaysia, Sabah, Sarawak and Labuan', K8: 'K8, moved or in transit with the duty unpaid', K9: 'K9, taken out of a bonded place',
}

/** One kind of goods on the declaration. Boxes that aren't filled in are missing. */
export interface Goods {
  id: string
  description?: string; hsCode?: string; origin?: string; quantity?: number; unit?: string
  /** In the currency of the invoice. */
  value?: number
  /** In percent. */
  duty?: number; excise?: number; tax?: number
  permit?: 'no' | 'yes'; agency?: string; permitNo?: string; permitUntil?: string
}
export interface Customs {
  form: CustomsForm
  station?: string; declarationNo?: string; submittedOn?: string; releasedOn?: string; dutyPaidOn?: string; receiptNo?: string
  currency?: string
  /** What customs counts one unit of that currency for, in RM. */
  rate?: number
  /** Whether the value already includes freight and insurance. */
  basis?: 'FOB' | 'CIF'
  /** In RM. */
  freight?: number; insurance?: number
  goods: Goods[]
}
export const AGENCIES = ['SIRIM', 'MITI', 'MAQIS', 'Ministry of Health', 'MCMC', 'Department of Environment', 'Atomic Energy (Atom Malaysia)', 'Royal Malaysia Police', 'FAMA', 'Malaysian Timber Industry Board']

export const defaultForm = (type: JobType): CustomsForm => (isImport(type) ? 'K1' : type === 'sea_export_local' ? 'K3' : 'K2')
/** Only these have duty to pay on the declaration. */
export const hasDuty = (c: Customs) => c.form === 'K1' || c.form === 'K9' || c.form === 'K2'
export const hasSalesTax = (c: Customs) => c.form === 'K1' || c.form === 'K9'
export const hsDigits = (code = '') => code.replace(/\D/g, '')

/** With dots, because Excel drops the first zero of a plain number. */
export const hsShown = (code = '') => hsDigits(code).replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3.$4')

/** Fills in empty boxes from the job sheet, which the supplier's documents were read into. Never replaces anything. */
export function fillFromSheet(j: Job) {
  const c = (j.customs ??= { form: defaultForm(j.type), goods: [] })
  const first = (c.goods[0] ??= { id: `${j.id}-1` })
  const f = j.fields
  const [, currency, amount] = f.invoiceValue?.match(/^\s*([A-Z]{3})?\s*([\d,]+(?:\.\d+)?)/i) ?? []
  const [, count, unit] = f.quantity?.match(/([\d,]+(?:\.\d+)?)\s*(\S*)/) ?? []
  const number = (s?: string) => (s ? Number(s.replace(/,/g, '')) : undefined)
  const goods: Partial<Goods> = { description: f.description, hsCode: f.hsCode, origin: f.originCountry, quantity: number(count), unit, value: c.goods.length === 1 ? number(amount) : undefined }
  for (const [k, v] of Object.entries(goods)) if (v !== undefined && v !== '') (first as unknown as Record<string, unknown>)[k] ??= v
  if (currency) c.currency ??= currency.toUpperCase()
  if (/^(CIF|CIP|DAP|DPU|DDP)$/i.test(f.term ?? '')) c.basis ??= 'CIF'
  else if (/^(FOB|FCA|EXW|FAS|EX-WORK)$/i.test(f.term ?? '')) c.basis ??= 'FOB'
}

export interface GoodsDuty { id: string; /** In RM: CIF for an import, FOB for an export. */ value: number; duty: number; excise: number; tax: number }
export interface DutyTotals { goods: GoodsDuty[]; value: number; duty: number; excise: number; tax: number; toPay: number; /** Something it depends on isn't filled in. */ partial: boolean }

const rateOf = (c: Customs) => (c.currency === 'MYR' || c.currency === 'RM' ? 1 : c.rate)
/** An estimate. Freight and insurance are shared out by value. Excise is on CIF and duty, and sales tax on all three. */
export function duties(c: Customs): DutyTotals {
  const rate = rateOf(c)
  const all = c.goods.reduce((n, g) => n + (g.value ?? 0), 0)
  const extra = c.basis === 'CIF' || !hasSalesTax(c) ? 0 : (c.freight ?? 0) + (c.insurance ?? 0)
  const goods = c.goods.map((g) => {
    const value = round2((g.value ?? 0) * (rate ?? 0) + (all ? (extra * (g.value ?? 0)) / all : 0))
    const duty = hasDuty(c) ? round2((value * (g.duty ?? 0)) / 100) : 0
    const excise = hasSalesTax(c) ? round2(((value + duty) * (g.excise ?? 0)) / 100) : 0
    const tax = hasSalesTax(c) ? round2(((value + duty + excise) * (g.tax ?? 0)) / 100) : 0
    return { id: g.id, value, duty, excise, tax }
  })
  const add = (k: 'value' | 'duty' | 'excise' | 'tax') => round2(goods.reduce((n, g) => n + g[k], 0))
  const [duty, excise, tax] = [add('duty'), add('excise'), add('tax')]
  const partial = !c.goods.length || !rate || c.goods.some((g) => g.value === undefined || (hasSalesTax(c) && (g.duty === undefined || g.tax === undefined))) || (hasSalesTax(c) && (!c.basis || (c.basis === 'FOB' && c.freight === undefined)))
  return { goods, value: add('value'), duty, excise, tax, toPay: round2(duty + excise + tax), partial }
}

/** The day the permits have to be valid on. */
const travelDay = (j: Job) => (isImport(j.type) ? j.fields.etaPod : j.fields.etdPol)?.slice(0, 10) ?? ''
const nameOf = (g: Goods, i: number) => g.description?.slice(0, 40) || `Item ${i + 1}`
/** Permits that are needed but not in hand, or that run out too early. */
export function permitProblems(j: Job): string[] {
  return (j.customs?.goods ?? []).flatMap((g, i) => {
    if (g.permit !== 'yes' || j.customs!.releasedOn) return []
    const what = `${g.agency ? `${g.agency} permit` : 'Permit'} for ${nameOf(g, i)}`
    if (!g.permitNo) return [`${what} is missing`]
    return g.permitUntil && travelDay(j) && g.permitUntil < travelDay(j) ? [`${what} runs out before the ${isImport(j.type) ? 'ETA' : 'ETD'}`] : []
  })
}

/** What is still needed before the declaration can be typed in. */
export function gaps(j: Job): string[] {
  const c = j.customs
  if (!c) return []
  const list: string[] = []
  if (!c.currency) list.push('Currency of the invoice')
  else if (!rateOf(c)) list.push(`Customs exchange rate for ${c.currency}`)
  if (hasSalesTax(c) && !c.basis) list.push('Whether the value includes freight and insurance')
  if (hasSalesTax(c) && c.basis === 'FOB' && c.freight === undefined) list.push('Freight')
  if (hasSalesTax(c) && c.basis === 'FOB' && c.insurance === undefined) list.push('Insurance')
  if (!c.goods.length) list.push('The goods')
  c.goods.forEach((g, i) => {
    const missing = [
      !g.description && 'description', !hsDigits(g.hsCode) ? 'HS code' : hsDigits(g.hsCode).length !== 10 && 'all 10 digits of the HS code', !g.origin && 'country of origin', g.quantity === undefined && 'quantity', g.value === undefined && 'value',
      hasSalesTax(c) && g.duty === undefined && 'duty rate', hasSalesTax(c) && g.tax === undefined && 'sales tax rate', !g.permit && 'whether it needs a permit',
    ].filter(Boolean)
    if (missing.length) list.push(`${nameOf(g, i)}: ${missing.join(', ')}`)
  })
  return [...list, ...permitProblems(j)]
}

/** The declaration as rows, to paste into the customs system or a spreadsheet. */
export function declarationTable(j: Job): string[][] {
  const c = j.customs!
  const d = duties(c)
  const f = j.fields
  const text = (n?: number) => (n === undefined ? '' : String(n))
  const rows: [string, string | undefined][] = [
    ['Form', c.form], ['Our job', j.jobNo], ['Customs station', c.station], ['Declaration no', c.declarationNo], ['Importer / consignee', f.consignee || (isImport(j.type) ? f.billTo : '')], ['Exporter / shipper', f.shipper || (isImport(j.type) ? '' : f.billTo)],
    ['Vessel / flight', f.vessel], ['From', f.pol], ['To', f.pod], ['ETD', f.etdPol], ['ETA', f.etaPod], ['BL / AWB', f.mblNo || f.bookingNo], ['House BL / AWB', f.hblNo], ['SCN', f.scn], ['Containers', j.containers.map((x) => x.no).filter(Boolean).join(' ')],
    ['Packages', f.packages], ['Gross weight', f.weight], ['Measurement', f.measurement], ['Supplier invoice', f.supplierInvoiceNo], ['Form E', f.formENo], ['Currency', c.currency], ['Exchange rate', text(rateOf(c))], ['Value includes', c.basis], ['Freight (RM)', text(c.freight)], ['Insurance (RM)', text(c.insurance)],
  ]
  return [
    ...rows.filter(([, v]) => v).map(([a, b]) => [a, b!]), [],
    ['No', 'HS code', 'Description', 'Origin', 'Quantity', 'Unit', `Value (${c.currency ?? '?'})`, hasSalesTax(c) ? 'CIF (RM)' : 'Value (RM)', 'Duty %', 'Duty (RM)', 'Excise %', 'Excise (RM)', 'Sales tax %', 'Sales tax (RM)', 'Permit agency', 'Permit no', 'Permit until'],
    ...c.goods.map((g, i) => [String(i + 1), hsShown(g.hsCode), g.description ?? '', g.origin ?? '', text(g.quantity), g.unit ?? '', text(g.value), text(d.goods[i]!.value), text(g.duty), text(d.goods[i]!.duty), text(g.excise), text(d.goods[i]!.excise), text(g.tax), text(d.goods[i]!.tax), g.agency ?? '', g.permitNo ?? '', g.permitUntil ?? '']),
  ]
}
const oneLine = (s: string) => s.replace(/[\t\r\n]+/g, ' ')
export const asTabs = (rows: string[][]) => rows.map((r) => r.map(oneLine).join('\t')).join('\n')
/** For Excel. Text that looks like a formula gets an apostrophe, so that opening the file never runs one. */
export const asCsv = (rows: string[][]) => `\ufeff${rows.map((r) => r.map((s) => (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s)).map((s) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)).join(',')).join('\r\n')}`

/** The costing lines for duty and sales tax. Sheets without a sales tax line get both on the duty line. */
export function dutyCharges(type: JobType, d: DutyTotals): { id: string; planned: number }[] {
  const find = (re: RegExp) => CHARGES[type].find((c) => re.test(c.label))?.id
  const [duty, tax] = [find(/^Customs? Duty/i), find(/Sales Tax/i)]
  if (!duty) return []
  return (tax ? [{ id: duty, planned: round2(d.duty + d.excise) }, { id: tax, planned: d.tax }] : [{ id: duty, planned: d.toPay }]).filter((x) => x.planned > 0)
}
