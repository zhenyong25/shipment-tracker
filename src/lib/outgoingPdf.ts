import { jsPDF } from 'jspdf'
import { encode } from 'uqr'
import { logoUrl } from './brand'
import type { Company } from './company'
import { formatDate, money, sum } from './job'
import { publicLink, type EInvoice } from './einvoice'
import { sstByRate, sstOn } from './sst'
import { draftTotal, OUTGOING, tidy, type Draft } from './outgoing'

const LEFT = 18
const RIGHT = 192
const BOTTOM = 276
const GREY = 105

let logo: Promise<Uint8Array | undefined> | undefined
const loadLogo = () => (logo ??= logoUrl ? fetch(logoUrl).then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : undefined)).catch(() => undefined) : Promise.resolve(undefined))

/** Writes a draft as an A4 PDF with real, searchable text. */
export async function writePdf(d: Draft, company: Company, einvoice?: EInvoice): Promise<Blob> {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const title = d.kind === 'quotation' ? 'QUOTATION' : OUTGOING[d.kind].title
  pdf.setProperties({ title: `${title} ${d.number}`, author: company.name })
  let y = 18

  const font = (size: number, bold = false, grey = 0) => { pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(grey) }
  const height = () => pdf.getFontSize() * 0.3528 * 1.35
  const room = (needed: number) => { if (y + needed > BOTTOM) { pdf.addPage(); y = 20 } }
  /** Writes text that wraps, and moves on to a new page when it has to. */
  const paragraph = (text: string, x = LEFT, width = RIGHT - x) => {
    for (const line of pdf.splitTextToSize(tidy(text), width) as string[]) {
      room(height())
      pdf.text(line, x, y)
      y += height()
    }
  }
  const rule = () => { pdf.setDrawColor(205); pdf.line(LEFT, y, RIGHT, y) }

  // Letterhead
  const image = await loadLogo()
  let x = LEFT
  if (image) {
    const { width, height: h } = pdf.getImageProperties(image)
    const w = Math.min(34, (14 * width) / h)
    pdf.addImage(image, 'PNG', LEFT, 13, w, (w * h) / width)
    x = LEFT + w + 6
  }
  font(12, true)
  paragraph(company.name, x)
  font(8.5, false, GREY)
  if (company.details) paragraph(company.details, x)
  if (d.kind === 'invoice' && company.sstNo) paragraph(`SST registration no: ${company.sstNo}`, x)
  y = Math.max(y, 30) + 2
  rule()
  y += 11

  font(17, true)
  pdf.text(title, LEFT, y)
  font(10)
  pdf.text(`${{ invoice: 'Invoice no', quotation: 'Quotation no', arrival: 'Reference', si: 'Reference' }[d.kind]}: ${tidy(d.number)}`, RIGHT, y - 4, { align: 'right' })
  pdf.text(`Date: ${formatDate(d.date)}`, RIGHT, y + 1, { align: 'right' })
  y += 11
  font(8.5, false, GREY)
  pdf.text(d.kind === 'invoice' ? 'Bill to' : 'To', LEFT, y)
  y += 5
  font(10.5, true)
  paragraph(d.to || '-', LEFT, 110)
  y += 4

  // Details, in two columns. A long value gets the whole width.
  const cell = (r: { label: string; value: string }, at: number, width: number) => {
    font(8.5, false, GREY)
    pdf.text(r.label, at, y)
    font(10)
    const lines = pdf.splitTextToSize(tidy(r.value), width) as string[]
    pdf.text(lines, at, y + 4.6, { lineHeightFactor: 1.35 })
    return 4.6 + lines.length * height() + 2.5
  }
  const rows = d.rows.filter((r) => r.value.trim())
  const isLong = (r?: { value: string }) => { font(10); return !!r && (pdf.splitTextToSize(tidy(r.value), 82) as string[]).length > 2 }
  for (let i = 0; i < rows.length;) {
    const [a, b] = [rows[i]!, rows[i + 1]]
    const wide = isLong(a)
    font(10)
    room(wide ? 8 + (pdf.splitTextToSize(tidy(a.value), RIGHT - LEFT) as string[]).length * height() : 18)
    if (wide) { y += cell(a, LEFT, RIGHT - LEFT); i++ }
    else if (b && !isLong(b)) { y += Math.max(cell(a, LEFT, 82), cell(b, 108, 82)); i += 2 }
    else { y += cell(a, LEFT, 82); i++ }
  }

  /** A table row with the last column on the right. */
  const tableRow = (left: string, right: string, bold = false) => {
    font(10, bold)
    const lines = pdf.splitTextToSize(tidy(left), 125) as string[]
    room(lines.length * height() + 4)
    pdf.text(lines, LEFT, y + 4, { lineHeightFactor: 1.35 })
    pdf.text(tidy(right), RIGHT, y + 4, { align: 'right' })
    y += lines.length * height() + 2.5
    rule()
    y += 1
  }
  if (d.containers.length) {
    y += 3
    tableRow('Container no', 'Seal no', true)
    for (const c of d.containers) tableRow(c.no, c.seal || '-')
  }
  if (d.lines.length) {
    y += 3
    tableRow('Charge', 'Amount (RM)', true)
    const taxes = sstByRate(d.lines)
    for (const l of d.lines) tableRow(l.text + (taxes.length && l.rate ? `\nSST ${l.rate}%: RM ${money(sstOn(l))}` : ''), money(l.amount))
    if (taxes.length) {
      tableRow('Total without SST', money(sum(d.lines.map((l) => l.amount))))
      for (const t of taxes) tableRow(`SST ${t.rate}% on RM ${money(t.amount)}`, money(t.tax))
    }
    tableRow('Total', `RM ${money(draftTotal(d))}`, true)
  }
  if (d.notes.trim()) { y += 7; font(10); paragraph(d.notes) }
  if (d.kind === 'invoice' && company.payment.trim()) {
    y += 7
    room(14)
    font(10, true)
    paragraph('Payment')
    font(10)
    paragraph(company.payment)
  }

  const link = publicLink(einvoice)
  if (link) {
    const { data, size } = encode(link, { ecc: 'M', border: 0 })
    const side = 28
    y += 8
    room(side + 2)
    const [top, dot] = [y - 3, side / size]
    pdf.setFillColor('#000')
    data.forEach((row, i) => row.forEach((dark, k) => { if (dark) pdf.rect(LEFT + k * dot, top + i * dot, dot + 0.01, dot + 0.01, 'F') }))
    font(10, true)
    paragraph(einvoice!.live ? 'e-Invoice validated by LHDN' : 'TEST ONLY. This is not an e-invoice.', LEFT + side + 6)
    font(8.5, false, GREY)
    paragraph(`LHDN number: ${einvoice!.uuid}`, LEFT + side + 6)
    if (einvoice!.validatedAt) paragraph(`Validated: ${new Date(einvoice!.validatedAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' })}`, LEFT + side + 6)
    paragraph('Scan the code to check it at LHDN.', LEFT + side + 6)
    y = Math.max(y, top + side + 4)
  }

  const pages = pdf.getNumberOfPages()
  for (let n = 1; n <= pages; n++) {
    pdf.setPage(n)
    font(8, false, GREY)
    pdf.text(`${title} ${tidy(d.number)}`, LEFT, 287)
    pdf.text(`Page ${n} of ${pages}`, RIGHT, 287, { align: 'right' })
  }
  return pdf.output('blob')
}
