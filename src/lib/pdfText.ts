/** A piece of PDF text and where it sits on the page (y grows upwards). */
export interface TextItem { x: number; y: number; text: string }

const SAME_ROW = 4
export const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
const withoutColon = (s: string) => s.replace(/^\s*[:：]\s*/, '')

/** Items on the same row as `y`, from left to right. */
export const rowAt = (items: TextItem[], y: number, tolerance = SAME_ROW) =>
  items.filter((i) => Math.abs(i.y - y) <= tolerance).sort((a, b) => a.x - b.x)

/** The text to the right of a label, on the same row and before `maxX`. */
export function valueOf(items: TextItem[], label: RegExp, maxX = Infinity): string {
  const at = items.find((i) => label.test(i.text))
  if (!at) return ''
  // Sometimes the label and its value are one piece of text.
  const inline = clean(withoutColon(at.text.replace(label, '')))
  if (inline) return inline
  return clean(rowAt(items, at.y).filter((i) => i !== at && i.x > at.x && i.x < maxX).map((i) => withoutColon(i.text)).join(' '))
}

/** The first row of text under a label, between two x positions. */
export function valueUnder(items: TextItem[], label: RegExp, minX: number, maxX: number, maxDrop = 18): string {
  const at = items.find((i) => label.test(i.text))
  if (!at) return ''
  const under = items.filter((i) => i.x >= minX && i.x < maxX && i.y < at.y - 2 && i.y >= at.y - maxDrop)
  if (!under.length) return ''
  return clean(rowAt(under, Math.max(...under.map((i) => i.y)), 2).map((i) => i.text).join(' '))
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** Finds a date such as 2026-10-21, 21-10-2026, 21-OCT-26, 21 OCT 2026 or OCT.21,2026, and returns YYYY-MM-DD. */
export function toIsoDate(s: string): string {
  const iso = s.match(/\d{4}-\d{2}-\d{2}/)
  if (iso) return iso[0]
  const numeric = s.match(/\b(\d{2})[-/](\d{2})[-/](\d{4})\b/)
  if (numeric) return `${numeric[3]}-${numeric[2]}-${numeric[1]}`
  const dayFirst = s.match(/\b(\d{1,2})[- ]([A-Z]{3})[- ](\d{4}|\d{2})\b/i)
  const monthFirst = s.match(/\b([A-Z]{3})\.? ?(\d{1,2}), ?(\d{4})\b/i)
  const [day, name, year] = dayFirst ? dayFirst.slice(1) : monthFirst ? [monthFirst[2], monthFirst[1], monthFirst[3]] : []
  const month = MONTHS.indexOf((name ?? '').toUpperCase()) + 1
  if (!day || !year || !month) return ''
  return `${year.padStart(4, '20')}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`
}

export const toNumber = (s: string) => (/^-?[\d,]+(\.\d+)?$/.test(s.trim()) ? Number(s.replace(/,/g, '')) : null)
export const withoutBlanks = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v))
export const CONTAINER_NO = /\b[A-Z]{3}U\d{7}\b/g
