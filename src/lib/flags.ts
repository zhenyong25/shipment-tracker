import { findPlace } from './ports'

/** Flag pictures by country code, such as MY. Pictures, because Windows can't show flag emoji. Each is only fetched when it is on screen. */
const PICTURES = Object.fromEntries(
  Object.entries(import.meta.glob<string>('/node_modules/country-flag-icons/3x2/[A-Z][A-Z].svg', { query: '?url&no-inline', import: 'default', eager: true })).map(([path, url]) => [path.slice(-6, -4), url]),
)
export const flagUrl = (country: string): string | undefined => PICTURES[country]

const names = new Intl.DisplayNames('en', { type: 'region' })
export const countryName = (country: string) => names.of(country) ?? country

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z]+/g, ' ').trim()
const OTHER_NAMES: Record<string, string> = {
  USA: 'US', 'U S A': 'US', 'UNITED STATES OF AMERICA': 'US', UK: 'GB', 'U K': 'GB', ENGLAND: 'GB', 'GREAT BRITAIN': 'GB', UAE: 'AE', 'U A E': 'AE', 'P R CHINA': 'CN', 'VIET NAM': 'VN',
  KOREA: 'KR', 'REPUBLIC OF KOREA': 'KR', BURMA: 'MM', MYANMAR: 'MM', TURKEY: 'TR', HOLLAND: 'NL', 'THE NETHERLANDS': 'NL', 'CZECH REPUBLIC': 'CZ',
}
/** Longest first, so that Papua New Guinea isn't taken for Guinea. */
const COUNTRIES = [...Object.keys(PICTURES).map((code) => [plain(countryName(code)), code] as const), ...Object.entries(OTHER_NAMES)].sort((a, b) => b[0].length - a[0].length)
/** Places that end in the name of another country. */
const NOT_COUNTRIES = /\b(PORT OF SPAIN|NEW MEXICO|NEW JERSEY|ATLANTA GEORGIA|SAVANNAH GEORGIA)$/

/** The country of a port or airport as people write it, or empty when that isn't certain. */
export function countryOf(text: string | undefined, byAir = false): string {
  if (!text?.trim()) return ''
  const place = findPlace(text, byAir) ?? findPlace(text, !byAir)
  if (place) return place.country
  const words = plain(text)
  if (NOT_COUNTRIES.test(words)) return ''
  return COUNTRIES.find(([name]) => words === name || words.endsWith(` ${name}`))?.[1] ?? ''
}
