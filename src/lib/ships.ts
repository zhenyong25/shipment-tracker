import type { Job } from './job'
import { isAir } from './voyage'

export type ShipSize = 'feeder' | 'standard' | 'large'
/** How a ship looks on the globe. */
export interface ShipLook { size: ShipSize; hull: string }

/** Hull colours close to what these shipping lines use. */
const LINES: [line: RegExp, hull: string][] = [
  [/\b(CMA|CNC|ANL|APL)\b/i, '#1d4a86'], [/MAERSK|SEALAND/i, '#62b5dc'], [/\bMSC\b|MEDITERRANEAN SHIPPING/i, '#8a7a55'], [/EVERGREEN|\bEVER \w/i, '#1c7a48'],
  [/OCEAN NETWORK|\bONE \w/i, '#c2297c'], [/HAPAG/i, '#d5601f'], [/COSCO|OOCL/i, '#5b6b7a'], [/SINOKOR|\bSNL\b/i, '#a52a32'], [/\bHMM\b|HYUNDAI/i, '#27507a'],
  [/YANG MING|\bYM \w/i, '#6d7f8c'], [/WAN HAI/i, '#2c6fae'], [/KMTC/i, '#b5452c'], [/\bPIL\b|PACIFIC INTERNATIONAL|KOTA \w/i, '#8f2f2a'], [/\bZIM\b/i, '#3b4a5a'],
]
/** For other lines, so that different ships still look different. */
const OTHERS = ['#7a3b8f', '#2f7f86', '#a8752a', '#3f5fa8', '#7d3546', '#4f7a35']

const DAY = 86_400_000
/** Ships on longer voyages are usually larger. This is a guess from the sailing time, not the real size. */
export function shipSize(job: Job): ShipSize {
  const { etdPol, etaPod } = job.fields
  if (job.type === 'sea_export_local') return 'feeder'
  const days = etdPol && etaPod ? (Date.parse(etaPod.slice(0, 10)) - Date.parse(etdPol.slice(0, 10))) / DAY : NaN
  if (days >= 0 && days <= 5) return 'feeder'
  return days >= 18 ? 'large' : 'standard'
}

/** The same vessel always gets the same colour. */
export function shipLook(job: Job): ShipLook | undefined {
  if (isAir(job)) return undefined
  const { vessel = '', carrier = '' } = job.fields
  const known = LINES.find(([line]) => line.test(vessel) || line.test(carrier))
  const name = (vessel.split('/')[0]!.trim() || carrier || job.id).toLowerCase()
  const mixed = [...name].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16_777_619), 2_166_136_261)
  const number = (mixed ^ (mixed >>> 15)) >>> 0
  return { size: shipSize(job), hull: known?.[1] ?? OTHERS[number % OTHERS.length]! }
}
