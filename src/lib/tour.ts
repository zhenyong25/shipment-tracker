import type { GlobeVoyage } from './globe'
import { findPlace } from './ports'
import type { ShipLook } from './ships'

const LOOKS: Record<string, ShipLook> = {
  shanghai: { size: 'standard', hull: '#1d4a86' }, hamburg: { size: 'large', hull: '#1c7a48' }, sydney: { size: 'standard', hull: '#a52a32' }, mumbai: { size: 'feeder', hull: '#7a3b8f' },
}
/** Example routes for the sign-in page. They aren't real shipments. */
const ROUTES: [id: string, from: string, to: string, direction: 'import' | 'export', air: boolean, fraction: number][] = [
  ['shanghai', 'Shanghai', 'Port Klang', 'import', false, 0.45],
  ['hamburg', 'Port Klang', 'Hamburg', 'export', false, 0.4],
  ['tokyo', 'KUL', 'NRT', 'export', true, 0.5],
  ['sydney', 'Port Klang', 'Sydney', 'export', false, 0.35],
  ['mumbai', 'Nhava Sheva', 'Port Klang', 'import', false, 0.55],
  ['dubai', 'DXB', 'KUL', 'import', true, 0.3],
]
export const TOUR: GlobeVoyage[] = ROUTES.flatMap(([id, a, b, direction, air, fraction]) => {
  const [from, to] = [findPlace(a, air), findPlace(b, air)]
  return from && to ? [{ id, label: `${from.name} to ${to.name}`, from, to, direction, air, fraction, ship: LOOKS[id] }] : []
})
/** The ones to choose from. */
export const FEATURED = ['shanghai', 'hamburg', 'tokyo']
