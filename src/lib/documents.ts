import { AFR, CHARGES } from './charges'
import { round2, sum, type InvoiceLine } from './job'
import { isImport, type InvoiceKind, type JobType } from './jobTypes'
import { clean, CONTAINER_NO, rowAt, toIsoDate, toNumber, valueOf, withoutBlanks, type TextItem } from './pdfText'
import { parseShippingDoc, type ShippingDoc } from './shippingDocs'

export interface BookingDoc {
  kind: 'booking'
  /** When the booking was made, or empty. */
  date: string
  fields: Record<string, string>
  /** Things the job sheet needs that this booking leaves blank. */
  missing: string[]
}
export interface InvoiceDoc {
  kind: 'invoice'
  source: InvoiceKind
  supplier: string
  /** Who the invoice is addressed to, on layouts that may be billed straight to the customer. */
  billedTo?: string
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
export type ParsedDoc = BookingDoc | InvoiceDoc | ShippingDoc

const isoDateTime = (s: string) => {
  const m = s.match(/(\d{4}-\d{2}-\d{2})[ T]+(\d{2}:\d{2})/)
  return m ? `${m[1]}T${m[2]}` : ''
}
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
    etdPol: toIsoDate(left(/^E\.T\.D/i)),
    etaPod: toIsoDate(right(/^E\.T\.A/i)),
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
  return { kind: 'booking', date: toIsoDate(right(/^B\/K Date/i)), fields, missing }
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
    date: toIsoDate(valueOf(items, /^ISSUED DATE\s*:?/i)),
    blNo: all.match(/^\s*(SNKO\w+)\s*$/m)?.[1] ?? '',
    fields: withoutBlanks({
      vessel: [vessel, voyage].filter(Boolean).join(' / '),
      etdPol: toIsoDate(valueOf(items, /^Shipment:?/i)),
      pol: valueOf(items, /^Loading Port\s*:?/i),
      pod: valueOf(items, /^Dischar?ging Port\s*:?/i),
      carrier: clean(all.match(/^(SINOKOR MERCHANT MARINE CO\., LTD\.)$/m)?.[1] ?? ''),
    }),
    containers: [...new Set(all.match(CONTAINER_NO) ?? [])],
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
  const eta = toIsoDate(left(/^ETA$/))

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
    date: toIsoDate(right(/^Date$/)),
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
    containers: left(/^Container No\.?$/i).match(CONTAINER_NO) ?? [],
    lines, statedTotal,
    totalMatches: statedTotal !== null && Math.abs(sum(lines.map((l) => l.myr)) - statedTotal) < 0.01,
  }
}

/** The local charges that CMA CGM / CNC bills at the port of discharge. */
function parseCmaInvoice(items: TextItem[]): InvoiceDoc {
  const heading = items.find((i) => /^Charge Description$/.test(i.text))
  const end = items.find((i) => /^Currency Charge Totals$/.test(i.text))
  const table = heading && end ? items.filter((i) => i.y < heading.y - 5 && i.y > end.y + 5) : []

  const lines: InvoiceDoc['lines'] = []
  // Long names continue on the next row, which has no amount.
  for (const name of table.filter((i) => i.x >= 60 && i.x < 250).sort((a, b) => b.y - a.y)) {
    const row = rowAt(table, name.y, 2)
    const myr = toNumber(row.filter((i) => i.x > 520).at(-1)?.text ?? '')
    const last = lines.at(-1)
    if (myr === null) {
      if (last) last.name = clean(`${last.name} ${name.text}`)
      continue
    }
    const currency = row.find((i) => i.x > 380 && /^[A-Z]{3}$/.test(i.text))?.text ?? 'MYR'
    const original = toNumber(row.find((i) => i.x > 440 && i.x < 520)?.text ?? '')
    const foreign = currency === 'MYR' ? null : original
    lines.push({ name: name.text, currency, foreign, rate: foreign ? Math.round((myr / foreign) * 10_000) / 10_000 : 1, myr })
  }
  // SST is only given as one total, so it becomes its own line.
  const sst = toNumber(valueOf(items, /^Total SST$/)) ?? 0
  if (sst) lines.push({ name: 'SST', currency: 'MYR', rate: 1, foreign: null, myr: sst })

  const statedTotal = toNumber(valueOf(items, /^Total Including Tax$/))
  const title = items.find((i) => /^INVOICE$/.test(i.text))
  const pod = valueOf(items, /^Discharge Port:/)
  return {
    kind: 'invoice', source: 'carrier', supplier: 'CMA CGM',
    billedTo: valueOf(items, /^Invoice To:/),
    direction: /KLANG|PENANG|PASIR GUDANG|TANJUNG PELEPAS|MALAYSIA/i.test(pod) ? 'import' : 'export',
    invoiceNo: title ? (items.filter((i) => Math.abs(i.x - title.x) < 5 && i.y < title.y - 2).sort((a, b) => b.y - a.y)[0]?.text ?? '') : '',
    date: toIsoDate(valueOf(items, /^Date:/)),
    blNo: valueOf(items, /^Bill of Lading:/, 290),
    fields: withoutBlanks({
      vessel: [valueOf(items, /^Vessel:/, 460), valueOf(items, /^Voyage:/, 130)].filter(Boolean).join(' / '),
      pol: valueOf(items, /^Load Port:/, 295), pod,
      etaPod: toIsoDate(valueOf(items, /^Call Date:/)),
    }),
    containers: valueOf(items, /^Container Number\(s\):/).match(CONTAINER_NO) ?? [],
    lines, statedTotal,
    totalMatches: statedTotal !== null && Math.abs(sum(lines.map((l) => l.myr)) - statedTotal) < 0.01,
  }
}

export function parseDocument(items: TextItem[]): ParsedDoc {
  if (!items.length) throw new Error('This PDF has no readable text. It is probably a scan or a photo. Open the job and enter the invoice by hand under Costing.')
  const shippingDoc = parseShippingDoc(items)
  if (shippingDoc) return shippingDoc
  if (items.some((i) => /^CMA CGM/i.test(i.text)) && items.some((i) => /^Charge Description$/.test(i.text))) {
    const doc = parseCmaInvoice(items)
    if (doc.invoiceNo && doc.lines.length) return doc
  }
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
  [AFR, /^AFR/i],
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
  [/CLEANING/i, /^Container Cleaning/i],
  [/PEAK SEASON|\bPSS\b/i, /^Peak Season/i],
  [/\bISPS\b/i, /ISPS/i],
  [/DEMURRAGE/i, /^Demur/i],
  [/DETENTION/i, /^Detention/i],
]

/** Suggests a costing line. `sure` is false when it only fits under a general line, or nowhere. */
export function suggestCharge(type: JobType, name: string, source: InvoiceKind = 'carrier'): { chargeId: string; sure: boolean } {
  const rows = CHARGES[type]
  // A carrier's documentation fee on an import is most likely for the delivery order, not for customs.
  if (source === 'carrier' && isImport(type) && /DOCUMENTATION/i.test(name)) {
    return { chargeId: rows.find((r) => /^Delivery Order/i.test(r.label))?.id ?? '', sure: false }
  }
  const rule = CHARGE_RULES.find(([invoice]) => invoice.test(name))
  const hit = rule && rows.find((r) => rule[1].test(r.label))
  if (hit) return { chargeId: hit.id, sure: true }
  const general = source === 'haulier' ? /^Haulage/i : /^Other Charges$/i
  return { chargeId: rows.find((r) => general.test(r.label))?.id ?? '', sure: false }
}
