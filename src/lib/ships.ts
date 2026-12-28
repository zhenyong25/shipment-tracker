import type { Job } from './job'
import { isAir } from './voyage'

export type ShipSize = 'feeder' | 'standard' | 'large'
/** How a ship looks on the globe. */
export interface ShipLook { size: ShipSize; hull: string }

/** Shipping lines, with a hull colour close to what each one uses. */
const LINES: [line: RegExp, hull: string, name: string][] = [
  [/\b(CMA|CNC|ANL|APL)\b/i, '#1d4a86', 'CMA CGM'], [/MAERSK|SEALAND/i, '#62b5dc', 'Maersk'], [/\bMSC\b|MEDITERRANEAN SHIPPING/i, '#8a7a55', 'MSC'], [/EVERGREEN|\bEVER \w/i, '#1c7a48', 'Evergreen'],
  [/OCEAN NETWORK|\bONE \w/i, '#c2297c', 'ONE'], [/HAPAG/i, '#d5601f', 'Hapag-Lloyd'], [/COSCO|OOCL/i, '#5b6b7a', 'COSCO'], [/SINOKOR|\bSNL\b/i, '#a52a32', 'Sinokor'], [/\bHMM\b|HYUNDAI/i, '#27507a', 'HMM'],
  [/YANG MING|\bYM \w/i, '#6d7f8c', 'Yang Ming'], [/WAN HAI/i, '#2c6fae', 'Wan Hai'], [/KMTC/i, '#b5452c', 'KMTC'], [/\bPIL\b|PACIFIC INTERNATIONAL|KOTA \w/i, '#8f2f2a', 'PIL'], [/\bZIM\b/i, '#3b4a5a', 'ZIM'],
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

/** A shipping line's usual name, however a document writes it. */
export const lineName = (text: string) => LINES.find(([line]) => line.test(text))?.[2]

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
