import type { Job } from './job'
import { isImport } from './jobTypes'

export type Direction = 'import' | 'export'
export type VoyageState = 'unknown' | 'waiting' | 'moving' | 'due'
export interface Voyage { state: VoyageState; /** How far along, from 0 to 1. */ fraction: number; text: string }

const DAY = 86_400_000
const startOf = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00`).getTime()
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

export const isAir = (j: Job) => j.type === 'air_export' || j.type === 'air_import'
/** Transport and warehouse jobs have no voyage. */
export const hasVoyage = (j: Job) => j.type !== 'transport' && j.type !== 'warehouse'
export const direction = (j: Job): Direction => (isImport(j.type) ? 'import' : 'export')

/** Estimates where a shipment is from its ETD and ETA. This isn't live tracking. */
export function voyage(job: Job, now = new Date()): Voyage {
  const { etdPol, etaPod } = job.fields
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const etd = etdPol ? startOf(etdPol) : NaN
  const eta = etaPod ? startOf(etaPod) : NaN
  const until = (t: number) => Math.round((t - today) / DAY)

  if (eta < etd) return { state: 'unknown', fraction: 0, text: 'The ETA is before the ETD' }
  if (until(eta) < 0) return { state: 'due', fraction: 1, text: `ETA was ${days(-until(eta))} ago` }
  if (until(eta) === 0) return { state: 'due', fraction: 1, text: 'ETA is today' }
  if (until(etd) > 0) return { state: 'waiting', fraction: 0, text: `Leaves in ${days(until(etd))}` }
  if (Number.isNaN(etd) || Number.isNaN(eta)) {
    const missing = [Number.isNaN(etd) && 'ETD', Number.isNaN(eta) && 'ETA'].filter(Boolean).join(' or ')
    return { state: 'unknown', fraction: 0, text: `No ${missing} yet` }
  }
  const fraction = Math.min(0.97, Math.max(0.03, (now.getTime() - etd) / (eta - etd)))
  return { state: 'moving', fraction, text: `${days(until(eta))} to ETA` }
}
