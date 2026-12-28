import { dueLabel, nextStep, type Job } from './job'
import { JOB_TYPES } from './jobTypes'
import { findPlace } from './ports'
import { isAir, voyage, type VoyageState } from './voyage'

/** A shipment with everything the home page shows about it. */
export type Trip = ReturnType<typeof tripOf>
export function tripOf(job: Job, now = new Date()) {
  const { steps } = JOB_TYPES[job.type]
  const place = (key: string) => findPlace(job.fields[key], isAir(job))
  return { job, trip: voyage(job, now), from: place('pol'), to: place('pod'), steps, done: steps.filter((s) => job.steps[s.id]).length, next: nextStep(job), late: dueLabel(job, now) }
}
export const isOnMap = (x: Trip) => !!x.from && !!x.to && x.from !== x.to

const ORDER: Record<VoyageState, number> = { moving: 0, due: 1, waiting: 2, unknown: 3 }
/** What needs attention first, then what is on its way, then by ETA. */
export const byUrgency = (a: Trip, b: Trip) =>
  Number(!!b.late) - Number(!!a.late) || ORDER[a.trip.state] - ORDER[b.trip.state] || (a.job.fields.etaPod ?? '9').localeCompare(b.job.fields.etaPod ?? '9')

export type Status = 'moving' | 'attention' | 'waiting'
export const hasStatus = (x: Trip, status?: Status) => !status || (status === 'attention' ? !!x.late : x.trip.state === status)
