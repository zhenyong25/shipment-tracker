import type { Job } from './job'
import { isImport } from './jobTypes'
import { clean, rowAt, toIsoDate, toNumber, valueOf, valueUnder, withoutBlanks, type TextItem } from './pdfText'

export type ShippingDocType = 'bl' | 'noa' | 'packing_list' | 'form_e' | 'commercial_invoice'
export const SHIPPING_DOCS: Record<ShippingDocType, string> = {
  bl: 'Bill of lading', noa: 'Notice of arrival', packing_list: 'Packing list', form_e: 'Form E', commercial_invoice: 'Commercial invoice',
}

export interface ShippingDoc {
  kind: 'shipping'
  docType: ShippingDocType
  /** The document's own number. */
  refNo: string
  /** The date printed on the document as its own, or empty. */
  date: string
  blNo: string
  fields: Record<string, string>
  containers: string[]
}

const amount = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 })
const withUnit = (n: number | null | undefined, unit: string) => (n ? `${amount(n)} ${unit}` : '')
const firstPart = (s: string) => s.split('/')[0]!.trim()

interface CargoRow { no: string; size: string; packages: string; goods: string; weight: number; cbm: number }

/** One entry per container, even when the same table is printed on several pages. */
function cargoRows(items: TextItem[], read: (row: TextItem[]) => Omit<CargoRow, 'no'>): CargoRow[] {
  const rows = new Map<string, CargoRow>()
  for (const at of items.filter((i) => /^[A-Z]{3}U\d{7}$/.test(i.text))) {
    if (!rows.has(at.text)) rows.set(at.text, { no: at.text, ...read(rowAt(items, at.y, 2).filter((i) => i.x > at.x)) })
  }
  return [...rows.values()]
}

function cargoFields(rows: CargoRow[]): Record<string, string> {
  const sizes = [...new Set(rows.map((r) => r.size))].filter(Boolean)
  const total = (of: (r: CargoRow) => number) => rows.reduce((n, r) => n + of(r), 0)
  const count = total((r) => parseInt(r.packages) || 0)
  return {
    volume: sizes.map((s) => `${rows.filter((r) => r.size === s).length} x ${s}`).join(', '),
    packages: count ? `${count} ${rows[0]!.packages.replace(/^\d+\s*/, '')}` : '',
    weight: withUnit(total((r) => r.weight), 'KGS'),
    measurement: withUnit(total((r) => r.cbm), 'CBM'),
  }
}

function parseBl(items: TextItem[]): ShippingDoc {
  const cells = (row: TextItem[], from: number, to: number) => clean(row.filter((i) => i.x >= from && i.x < to).map((i) => i.text).join(' '))
  const rows = cargoRows(items, (row) => ({
    size: cells(row, 100, 165).replace(/^\d+ x /i, ''),
    packages: cells(row, 165, 420),
    goods: '',
    weight: toNumber(cells(row, 420, 485)) ?? 0,
    cbm: toNumber(cells(row, 535, 600)) ?? 0,
  }))
  const cargo = items.find((i) => i.text === rows[0]?.no)
  // The goods are described under the container line, in the same column as the packages.
  const goods = cargo ? cells(rowAt(items.filter((i) => i.y < cargo.y - 5 && i.y > cargo.y - 25 && i.x >= 165 && i.x < 420), cargo.y - 18, 3), 165, 420) : ''
  const shipped = items.find((i) => /^Shipped/i.test(i.text))
  const vessel = valueUnder(items, /^VESSEL$/, 0, 130)
  const voyage = firstPart(valueUnder(items, /^VOYAGE NUMBER$/, 480, 620))
  const blNo = valueUnder(items, /^(WAYBILL|BILL OF LADING) NUMBER$/, 480, 620)
  const shippedOn = shipped ? toIsoDate(rowAt(items, shipped.y, 2).map((i) => i.text).join(' ')) : ''
  return {
    kind: 'shipping', docType: 'bl', refNo: blNo, date: toIsoDate(valueOf(items, /^PLACE AND DATE OF ISSUE/i)) || shippedOn, blNo, containers: rows.map((r) => r.no),
    fields: withoutBlanks({
      vessel: [vessel, voyage].filter(Boolean).join(' / '),
      pol: valueUnder(items, /^PORT OF LOADING$/, 130, 280),
      pod: valueUnder(items, /^PORT OF DISCHARGE$/, 280, 430),
      etdPol: shippedOn,
      carrier: valueOf(items, /^CARRIER:/),
      shipper: valueUnder(items, /^SHIPPER$/, 0, 280),
      consignee: valueUnder(items, /^CONSIGNEE$/, 0, 280),
      description: goods,
      ...cargoFields(rows),
    }),
  }
}

function parseNoa(items: TextItem[]): ShippingDoc {
  const cell = (label: RegExp, index: number) => {
    const at = items.find((i) => label.test(i.text))
    return at ? (rowAt(items, at.y, 2).filter((i) => i.x > at.x)[index]?.text ?? '') : ''
  }
  const rows = cargoRows(items, (row) => {
    const texts = row.map((i) => i.text)
    const size = texts.findIndex((t) => /^\d{2}[A-Z]{2}$/.test(t))
    return { size: texts[size] ?? '', packages: texts[size + 1] ?? '', goods: texts[size + 2] ?? '', weight: toNumber(texts[size + 3] ?? '') ?? 0, cbm: toNumber(texts[size + 4] ?? '') ?? 0 }
  })
  const vesselRow = /^VESSEL \/ VOY-NO/
  const blNo = cell(/^B\/L-NO/, 0)
  // The notice's own date has no label. It stands by itself above the vessel.
  const vesselY = items.find((i) => vesselRow.test(i.text))?.y ?? Infinity
  const issued = items.find((i) => i.y > vesselY + 10 && /^\d{1,2}-[A-Z]{3}-\d{2,4}$/i.test(i.text.trim()))
  return {
    kind: 'shipping', docType: 'noa', refNo: blNo, date: toIsoDate(issued?.text ?? ''), blNo, containers: rows.map((r) => r.no),
    fields: withoutBlanks({
      etaPod: toIsoDate(cell(vesselRow, 2)),
      vessel: [cell(vesselRow, 0), cell(vesselRow, 1)].filter(Boolean).join(' / '),
      pol: cell(/^POL\/POD/, 0),
      pod: cell(/^POL\/POD/, 1),
      scn: valueOf(items, /^CALL NO\b/),
      shipper: cell(/^SHIPPER:/, 0),
      consignee: cell(/^CONSIGNEE:/, 0),
      description: rows[0]?.goods ?? '',
      ...cargoFields(rows),
    }),
  }
}

/** The parts that a supplier's commercial invoice and packing list have in common. */
function parseTradeDoc(items: TextItem[]) {
  const refNo = valueOf(items, /^Invoice No\.?/i)
  const total = items.find((i) => /^Total\b/i.test(i.text))
  const totals = total ? rowAt(items, total.y, 2).map((i) => ({ ...i, value: toNumber(i.text) })).filter((i) => i.value !== null) : []
  const unit = items.find((i) => /^(PC|PCS|SET|SETS|UNIT|KG|KGS|CTN|CTNS)$/.test(i.text))?.text ?? ''
  const fields = {
    supplierInvoiceNo: refNo,
    shipper: items.filter((i) => /[A-Z]{3}/i.test(i.text)).reduce((top, i) => (i.y > top.y ? i : top)).text,
    consignee: valueOf(items, /^Messrs/i, 350),
    quantity: withUnit(totals[0]?.value, unit),
    originCountry: valueOf(items, /^Country of Origin/i),
    hsCode: valueOf(items, /^HS Code/i),
  }
  return { refNo, date: toIsoDate(valueOf(items, /^Date$/i)), totals, fields }
}

function parseCommercialInvoice(items: TextItem[]): ShippingDoc {
  const { refNo, date, totals, fields } = parseTradeDoc(items)
  const last = totals.at(-1)
  const currency = last && items.find((i) => /^[A-Z]{3}$/.test(i.text) && i.y > last.y && Math.abs(i.x - last.x) < 30)?.text
  return {
    kind: 'shipping', docType: 'commercial_invoice', refNo, date, blNo: '', containers: [],
    fields: withoutBlanks({
      ...fields,
      term: valueOf(items, /^Trade Term/i).match(/\b[A-Z]{3}\b/)?.[0] ?? '',
      invoiceValue: last && totals.length > 1 ? `${currency ?? ''} ${last.text}`.trim() : '',
    }),
  }
}

function parsePackingList(items: TextItem[]): ShippingDoc {
  const { refNo, date, totals, fields } = parseTradeDoc(items)
  const under = (label: RegExp) => {
    const heading = items.find((i) => label.test(i.text))
    return heading ? totals.find((t) => Math.abs(t.x - heading.x) < 25)?.value : null
  }
  return {
    kind: 'shipping', docType: 'packing_list', refNo, date, blNo: '', containers: [],
    fields: withoutBlanks({
      ...fields,
      weight: withUnit(under(/^Gross Weight/i), 'KGS'),
      packages: withUnit(under(/^(No\. of|Pallets)$/i), 'PALLETS'),
      measurement: withUnit(under(/^MEAS/i), 'CBM'),
    }),
  }
}

function parseFormE(items: TextItem[]): ShippingDoc {
  const refNo = valueOf(items, /^Reference No\.?/i)
  // The invoice number and date share a narrow column, so the number is split over several rows.
  const heading = items.find((i) => /^10\.\s*Number/i.test(i.text))
  const column = heading ? items.filter((i) => i.x >= heading.x - 5 && i.y < heading.y - 25 && i.y > heading.y - 110).sort((a, b) => b.y - a.y).map((i) => i.text) : []
  const dateAt = column.findIndex((t) => toIsoDate(t))
  const vessel = valueUnder(items, /^Vessel's name/i, 50, 300, 12)
  const voyage = vessel.match(/^(.*) (\S*\d\S*)$/)
  return {
    kind: 'shipping', docType: 'form_e', refNo, date: '', blNo: '', containers: [],
    fields: withoutBlanks({
      formENo: refNo,
      supplierInvoiceNo: column.slice(0, Math.max(dateAt, 0)).join(''),
      consignee: valueUnder(items, /^2\.\s*Products consigned to/i, 50, 300),
      vessel: voyage ? `${voyage[1]} / ${firstPart(voyage[2]!)}` : vessel,
      etdPol: toIsoDate(valueUnder(items, /^Departure date/i, 50, 300, 12)),
      pod: valueUnder(items, /^Port of Discharge$/i, 50, 300, 12),
      quantity: items.find((i) => /^[\d,]+ (PIECES|PCS|SETS|UNITS)$/i.test(i.text))?.text ?? '',
      originCountry: items.map((i) => i.text.match(/REPUBLIC OF (\w+)$/i)?.[1]).find(Boolean) ?? '',
      hsCode: valueOf(items, /^HS Code/i),
    }),
  }
}

/** Reads a document that belongs to an import, or returns undefined for anything else. */
export function parseShippingDoc(items: TextItem[]): ShippingDoc | undefined {
  const has = (re: RegExp) => items.some((i) => re.test(i.text.trim()))
  const doc =
    has(/^(WAYBILL|BILL OF LADING) NUMBER$/) && has(/^PORT OF LOADING$/) ? parseBl(items)
    : has(/^ARRIVAL NOTICE$/) && has(/^B\/L-NO/) ? parseNoa(items)
    : has(/^FORM E$/) && has(/^CERTIFICATE OF ORIGIN$/) ? parseFormE(items)
    : has(/^Commercial Invoice$/i) ? parseCommercialInvoice(items)
    : has(/^Packing List$/i) ? parsePackingList(items)
    : undefined
  return doc?.refNo ? doc : undefined
}

const plain = (s: string) => s.toUpperCase().replace(/KELANG/g, 'KLANG').replace(/[^A-Z0-9]/g, '')
const NUMERIC = ['weight', 'measurement', 'quantity', 'packages']

/** Whether two documents say the same thing, allowing for how each one writes it. */
export function sameValue(field: string, a: string, b: string): boolean {
  if (NUMERIC.includes(field)) {
    const [x, y] = [a, b].map((s) => toNumber(s.match(/[\d,]+(\.\d+)?/)?.[0] ?? ''))
    return x != null && y != null && Math.abs(x - y) < 0.05
  }
  const [x, y] = [plain(a), plain(b)] as const
  return x !== '' && y !== '' && (x.includes(y) || y.includes(x))
}

/** Finds the one import job a document belongs to, and says how. */
export function matchShippingDoc(doc: ShippingDoc, jobs: Job[]): { job: Job; by: string } | undefined {
  const same = (field: string) => (j: Job) => {
    const [a, b] = [doc.fields[field], j.fields[field]]
    return !!a && !!b && sameValue(field, a, b)
  }
  const exact = (a: string | undefined, b: string | undefined) => !!a && !!b && plain(a) === plain(b)
  const rules: [by: string, test: (j: Job) => boolean][] = [
    ['BL number', (j) => exact(doc.blNo, j.fields.mblNo) || exact(doc.blNo, j.fields.bookingNo)],
    ['supplier invoice number', (j) => exact(doc.fields.supplierInvoiceNo, j.fields.supplierInvoiceNo)],
    ['consignee and gross weight', (j) => same('consignee')(j) && same('weight')(j)],
    ['consignee and vessel', (j) => same('consignee')(j) && same('vessel')(j)],
  ]
  for (const [by, test] of rules) {
    const hits = jobs.filter((j) => isImport(j.type) && !j.completed && test(j))
    if (hits.length === 1) return { job: hits[0]!, by }
    // A BL number that is on no job means a new shipment, however similar it looks.
    if (hits.length > 1 || (by === 'BL number' && doc.blNo)) return undefined
  }
  return undefined
}
