import { CHARGES } from './charges'
import { round2, sum, type InvoiceLine } from './job'
import type { InvoiceKind, JobType } from './jobTypes'

/** A piece of PDF text and where it sits on the page (y grows upwards). */
export interface TextItem { x: number; y: number; text: string }

export interface BookingDoc {
  kind: 'booking'
  fields: Record<string, string>
  /** Things the job sheet needs that this booking leaves blank. */
  missing: string[]
}
export interface InvoiceDoc {
  kind: 'invoice'
  source: InvoiceKind
  supplier: string
  /** Whether the goods leave or enter Malaysia, when the invoice shows it. */
  direction: 'export' | 'import' | ''
  invoiceNo: string
  date: string
  blNo: string
  fields: Record<string, string>
  containers: string[]
  lines: Omit<InvoiceLine, 'chargeId'>[]
  statedTotal: number | null
  /** False when the lines don't add up to the total printed on the invoice. */
  totalMatches: boolean
}
export type ParsedDoc = BookingDoc | InvoiceDoc

const SAME_ROW = 4
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** The text to the right of a label, on the same row and before `maxX`. */
function valueOf(items: TextItem[], label: RegExp, maxX = Infinity): string {
  const at = items.find((i) => label.test(i.text))
  if (!at) return ''
  // Sometimes the label and its value are one piece of text.
  const inline = clean(at.text.replace(label, '').replace(/^\s*:/, ''))
  if (inline) return inline
  return clean(
    items
      .filter((i) => i !== at && Math.abs(i.y - at.y) <= SAME_ROW && i.x > at.x && i.x < maxX && i.text.trim() !== ':')
      .sort((a, b) => a.x - b.x)
      .map((i) => i.text.replace(/^:\s*/, ''))
      .join(' '),
  )
}

const isoDate = (s: string) => s.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? ''
const isoFromDayFirst = (s: string) => s.replace(/^.*?(\d{2})[-/](\d{2})[-/](\d{4}).*$/, '$3-$2-$1')
const isoDateTime = (s: string) => {
  const m = s.match(/(\d{4}-\d{2}-\d{2})[ T]+(\d{2}:\d{2})/)
  return m ? `${m[1]}T${m[2]}` : ''
}
const toNumber = (s: string) => (/^-?[\d,]+(\.\d+)?$/.test(s) ? Number(s.replace(/,/g, '')) : null)
const withoutBlanks = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v))

function parseBooking(items: TextItem[]): BookingDoc {
  const MIDDLE = 297 // The form has two columns of labels.
  const left = (label: RegExp) => valueOf(items, label, MIDDLE)
  const right = (label: RegExp) => valueOf(items.filter((i) => i.x >= MIDDLE), label)

  const closing = left(/^CNTR Closing/i)
  const docClosing = right(/^DOC Closing/i)
  const fields = withoutBlanks({
    bookingNo: left(/^Booking No\b/i),
    freightTerm: left(/^Freight Term/i),
    description: left(/^Commodity/i),
    vessel: left(/^VSL Name\/Voy/i).replace(/\s*\/\/\s*/, ' / '),
    etdPol: isoDate(left(/^E\.T\.D/i)),
    etaPod: isoDate(right(/^E\.T\.A/i)),
    pol: left(/^Port of Loading/i),
    pod: right(/^Port of Discharge/i),
    volume: left(/^Cntr Q'TY/i),
    carrier: valueOf(items, /^Carrier \/ Agent/i),
    closing: isoDateTime(closing),
    siCutoff: isoDateTime(docClosing),
  })
  const missing = ['ETA POL']
  if (!fields.closing) missing.push(closing ? `Container closing (the booking says "${closing}")` : 'Container closing')
  if (!fields.siCutoff) missing.push(docClosing ? `SI / document cut-off (the booking says "${docClosing}")` : 'SI / document cut-off')
  missing.push('Shipper and consignee')
  return { kind: 'booking', fields, missing }
}

function parseCarrierInvoice(items: TextItem[]): InvoiceDoc {
  const vessel = valueOf(items, /^Vessel Name:?/i, 315)
  const voyage = valueOf(items, /^Voyage:?/i, 435)
  const all = items.map((i) => i.text).join('\n')

  // Each charge row reads: name, currency, rate, foreign amount or "-", MYR, SST, local amount.
  const lines: InvoiceDoc['lines'] = []
  for (const cur of items.filter((i) => /^[A-Z]{3}$/.test(i.text.trim()))) {
    const row = items.filter((i) => Math.abs(i.y - cur.y) <= 2)
    const name = clean(row.filter((i) => i.x < cur.x).sort((a, b) => a.x - b.x).map((i) => i.text).join(' '))
    const cells = row.filter((i) => i.x > cur.x).sort((a, b) => a.x - b.x).map((i) => i.text.trim())
    const [rate, foreign, org, sst] = cells.map(toNumber)
    if (cells.length !== 5 || !name || rate == null || org == null) continue
    lines.push({ name, currency: cur.text.trim(), rate, foreign: foreign ?? null, myr: round2(org + (sst ?? 0)) })
  }

  const statedTotal = toNumber(valueOf(items, /^TOTAL MYR AMOUNT\s*(\(include SST\))?/i))
  return {
    kind: 'invoice',
    source: 'carrier',
    supplier: clean(all.match(/^(SINOKOR MALAYSIA SDN BHD)$/m)?.[1] ?? ''),
    direction: /MALAYSIA/i.test(valueOf(items, /^Loading Port\s*:?/i)) ? 'export' : 'import',
    invoiceNo: valueOf(items, /^INVOICE NO\s*:?/i),
    date: isoDate(valueOf(items, /^ISSUED DATE\s*:?/i)),
    blNo: all.match(/^\s*(SNKO\w+)\s*$/m)?.[1] ?? '',
    fields: withoutBlanks({
      vessel: [vessel, voyage].filter(Boolean).join(' / '),
      etdPol: isoDate(valueOf(items, /^Shipment:?/i)),
      pol: valueOf(items, /^Loading Port\s*:?/i),
      pod: valueOf(items, /^Dischar?ging Port\s*:?/i),
      carrier: clean(all.match(/^(SINOKOR MERCHANT MARINE CO\., LTD\.)$/m)?.[1] ?? ''),
    }),
    containers: [...new Set(all.match(/\b[A-Z]{3}U\d{7}\b/g) ?? [])],
    lines,
    statedTotal,
    totalMatches: statedTotal !== null && Math.abs(sum(lines.map((l) => l.myr)) - statedTotal) < 0.01,
  }
}

function parseHaulierInvoice(items: TextItem[]): InvoiceDoc {
  const MIDDLE = 350
  const left = (label: RegExp) => valueOf(items, label, MIDDLE)
  const right = (label: RegExp) => valueOf(items, label)
  const [pol = '', pod = ''] = right(/^Origin \/ Dest$/i).split('/').map(clean)
  const direction = /^MY/.test(pol) && !/^MY/.test(pod) ? 'export' : /^MY/.test(pod) && !/^MY/.test(pol) ? 'import' : ''
  const eta = isoFromDayFirst(left(/^ETA$/))

  // Each charge row reads: tax rate, name, quantity, amount before tax, tax, amount with tax.
  const lines: InvoiceDoc['lines'] = []
  for (const tax of items.filter((i) => /^\d+(\.\d+)? ?%$/.test(i.text))) {
    const row = items.filter((i) => i.x > tax.x && Math.abs(i.y - tax.y) <= 2).sort((a, b) => a.x - b.x).map((i) => clean(i.text))
    const total = toNumber(row.at(-1) ?? '')
    if (row.length !== 5 || total === null) continue
    lines.push({ name: row[0]!, currency: 'MYR', rate: 1, foreign: null, myr: total })
  }

  const supplier = clean(items.reduce((top, i) => (i.y > top.y ? i : top)).text)
  const statedTotal = toNumber(right(/^Total Amount Payable/i))
  return {
    kind: 'invoice', source: 'haulier', supplier, direction,
    invoiceNo: right(/^Invoice No\.?$/i),
    date: isoFromDayFirst(right(/^Date$/)),
    blNo: left(/^B\/L No\.?$/i),
    fields: withoutBlanks({
      vessel: left(/^VESSEL NAME \/ VOY$/i),
      pol, pod,
      // The haulier works at the Malaysian end, so this is the arrival there.
      [direction === 'import' ? 'etaPod' : 'etaPol']: direction ? eta : '',
      shipper: right(/^Shipper$/i),
      consignee: right(/^Consignee$/i),
      volume: left(/^Commodity$/i).match(/^\d+ x \w+/i)?.[0] ?? '',
      transportCompany: supplier,
    }),
    containers: left(/^Container No\.?$/i).match(/\b[A-Z]{3}U\d{7}\b/g) ?? [],
    lines, statedTotal,
    totalMatches: statedTotal !== null && Math.abs(sum(lines.map((l) => l.myr)) - statedTotal) < 0.01,
  }
}

export function parseDocument(items: TextItem[]): ParsedDoc {
  if (!items.length) throw new Error('This PDF has no readable text. It is probably a scan or a photo. Open the job and enter the invoice by hand under Costing.')
  if (items.some((i) => /^Booking Confirmation$/i.test(i.text.trim()))) {
    const doc = parseBooking(items)
    if (doc.fields.bookingNo) return doc
  } else if (items.some((i) => /^INVOICE$/.test(i.text.trim()))) {
    const doc = parseCarrierInvoice(items)
    if (doc.invoiceNo && doc.lines.length) return doc
  }
  // This haulier's layout, not just any page titled "Tax invoice".
  if (items.some((i) => /^TAX INVOICE$/i.test(i.text)) && items.some((i) => /^Origin \/ Dest$/i.test(i.text))) {
    const doc = parseHaulierInvoice(items)
    if (doc.invoiceNo && doc.lines.length) return doc
  }
  throw new Error('This layout is not recognised. Open the job and enter the invoice by hand under Costing.')
}

const CHARGE_RULES: [invoice: RegExp, sheet: RegExp][] = [
  [/OCEAN FREIGHT/i, /^Ocean Freight/i],
  [/BUNKER|\bBAF\b|\bEBS\b/i, /Bunker/i],
  [/LOADING DOCUMENTATION|BILL OF LADING|B\/L FEE/i, /^Bill Of Lading/i],
  [/DOCUMENTATION/i, /^Customs? Documentation/i],
  [/\bFORWARDING\b/i, /^Forwarding Charges/i],
  [/\bEFT\b/i, /Electronic Fund Transfer/i],
  [/\bFCL ?\/ ?LCL\b/i, /^FCL\/LCL/i],
  [/DEPOT GATE|GATE ENTRY/i, /^(Depot Gate|Gate Entry)/i],
  [/HAULAGE/i, /^Haulage/i],
  [/TRANSPORT/i, /^Tran?s?port Charges/i],
  [/\bEDI\b/i, /^EDI\b/i],
  [/\bSEAL\b/i, /^Container Seal/i],
  [/TERMINAL HANDLING|\bTHC\b/i, /^Terminal Handling/i],
  [/TELEX/i, /^Telex/i],
  [/PEAK SEASON|\bPSS\b/i, /^Peak Season/i],
  [/\bISPS\b/i, /ISPS/i],
  [/DEMURRAGE/i, /^Demur/i],
  [/DETENTION/i, /^Detention/i],
]

/** Suggests a costing line. `sure` is false when it only fits under a general line, or nowhere. */
export function suggestCharge(type: JobType, name: string, source: InvoiceKind = 'carrier'): { chargeId: string; sure: boolean } {
  const rows = CHARGES[type]
  const rule = CHARGE_RULES.find(([invoice]) => invoice.test(name))
  const hit = rule && rows.find((r) => rule[1].test(r.label))
  if (hit) return { chargeId: hit.id, sure: true }
  const general = source === 'haulier' ? /^Haulage/i : /^Other Charges$/i
  return { chargeId: rows.find((r) => general.test(r.label))?.id ?? '', sure: false }
}
