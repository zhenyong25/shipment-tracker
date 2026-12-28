import type { Container, Job } from './job'
import { daysSince } from './money'

/** From this many days left, a container needs attention. */
export const FREE_WARNING = 3

export interface FreeTime {
  container: Container; index: number
  state: 'ok' | 'soon' | 'over' | 'returned'
  /** Days left including today. Zero or less means charges have started. */
  left: number
  /** The last day without charges. */
  last: string
}

const addDays = (date: string, n: number) => new Date(Date.parse(`${date.slice(0, 10)}T00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

export const hasFreeTime = (j: Job) => j.type === 'sea_import'
export const freeFrom = (j: Job) => j.dischargedOn || j.fields.etaPod || ''

/** The time left for each container of a sea import. The day it comes off the ship is the first free day. */
export function freeTimes(j: Job, now = new Date()): FreeTime[] {
  const from = freeFrom(j)
  if (!hasFreeTime(j) || j.freeDays === undefined || !from) return []
  const last = addDays(from, j.freeDays - 1)
  return j.containers.map((container, index) => {
    const left = 1 - daysSince(last, container.returned ? new Date(`${container.returned.slice(0, 10)}T00:00`) : now)
    return { container, index, last, left, state: container.returned ? 'returned' : left <= 0 ? 'over' : left <= FREE_WARNING ? 'soon' : 'ok' }
  })
}

export function freeText({ state, left }: FreeTime): string {
  if (state === 'returned') return left <= 0 ? `Returned ${days(1 - left)} late` : 'Returned in time'
  return left <= 0 ? `${days(1 - left)} over free time` : left === 1 ? 'Last free day' : `${days(left)} left`
}

/** Containers that are over their free time, or nearly. */
export const urgentContainers = (j: Job, now = new Date()) => (j.completed ? [] : freeTimes(j, now).filter((f) => f.state === 'over' || f.state === 'soon'))
