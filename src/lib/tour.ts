import type { GlobeVoyage } from './globe'
import { findPlace } from './ports'
import type { ShipLook } from './ships'

const LOOKS: Record<string, ShipLook> = {
  shanghai: { size: 'standard', hull: '#1d4a86' }, hamburg: { size: 'large', hull: '#1c7a48' }, sydney: { size: 'standard', hull: '#a52a32' }, mumbai: { size: 'feeder', hull: '#7a3b8f' },
  busan: { size: 'standard', hull: '#1c7a48' }, jakarta: { size: 'feeder', hull: '#a52a32' }, losangeles: { size: 'large', hull: '#1d4a86' },
}
/** Example routes for the sign-in page. They aren't real shipments. */
const ROUTES: [id: string, from: string, to: string, direction: 'import' | 'export', air: boolean, fraction: number][] = [
  ['shanghai', 'Shanghai', 'Port Klang', 'import', false, 0.45],
  ['hamburg', 'Port Klang', 'Hamburg', 'export', false, 0.4],
  ['tokyo', 'KUL', 'NRT', 'export', true, 0.5],
  ['sydney', 'Port Klang', 'Sydney', 'export', false, 0.35],
  ['mumbai', 'Nhava Sheva', 'Port Klang', 'import', false, 0.55],
  ['dubai', 'DXB', 'KUL', 'import', true, 0.3],
  ['busan', 'Busan', 'Port Klang', 'import', false, 0.2],
  ['jakarta', 'Port Klang', 'Jakarta', 'export', false, 0.6],
  ['losangeles', 'Port Klang', 'Los Angeles', 'export', false, 0.25],
  ['hongkong', 'HKG', 'KUL', 'import', true, 0.7],
  ['london', 'KUL', 'LHR', 'export', true, 0.45],
]
export const TOUR: GlobeVoyage[] = ROUTES.flatMap(([id, a, b, direction, air, fraction]) => {
  const [from, to] = [findPlace(a, air), findPlace(b, air)]
  return from && to ? [{ id, label: `${from.name} to ${to.name}`, from, to, direction, air, fraction, ship: LOOKS[id] }] : []
})
/** The ones to choose from. */
export const FEATURED = ['shanghai', 'hamburg', 'tokyo', 'mumbai', 'sydney', 'dubai']

/** What a craft is doing at this point of its route. */
export function stage({ air }: GlobeVoyage, fraction: number): string {
  if (fraction < 0.07) return 'Departing'
  if (fraction > 0.97) return 'Arrived'
  return fraction > 0.85 ? 'Arriving' : air ? 'In the air' : 'At sea'
}
/** What happens along the way, as [how far, what]. */
export const eventsOf = ({ from, to, direction }: GlobeVoyage): [number, string][] => [
  [0.04, `Left ${from.name}`],
  [0.4, direction === 'import' ? 'Notice of arrival received' : 'BL confirmed'],
  [0.7, direction === 'import' ? 'K1 prepared' : 'Customer billed'],
  [0.97, `Arrived at ${to.name}`],
]
/** The last event that a craft passed on its way from one point to the next. */
export const passed = (v: GlobeVoyage, before: number, after: number) => eventsOf(v).filter(([at]) => before < at && at <= after).at(-1)?.[1]
