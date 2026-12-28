import { shallowRef } from 'vue'
import { matches, type Job } from './job'
import { fieldLabel } from './jobTypes'

/** Whether the search box that opens over any page is open. */
export const searching = shallowRef(false)

export interface Hit { job: Job; /** What was found, when it isn't the job number. */ where: string }
/** Jobs that have the words anywhere, best first: a number that starts with them, then the rest as given. */
export function findJobs(jobs: Job[], query: string, limit = 8): Hit[] {
  const q = query.trim().toLowerCase()
  if (!q) return jobs.slice(0, limit).map((job) => ({ job, where: '' }))
  const has = (v = '') => v.toLowerCase().includes(q)
  const where = (j: Job) => {
    if (has(j.jobNo)) return ''
    const box = j.containers.find((c) => has(c.no) || has(c.seal))
    if (box) return `Container ${box.no}`
    const invoice = j.invoices.find((i) => has(i.invoiceNo))
    if (invoice) return `Supplier invoice ${invoice.invoiceNo}`
    const field = Object.entries(j.fields).find(([, v]) => has(v))
    return field ? `${fieldLabel(j.type, field[0])}: ${field[1].slice(0, 80)}` : ''
  }
  const rank = (j: Job) => ([j.jobNo, j.fields.mblNo, j.fields.hblNo, j.fields.bookingNo, ...j.containers.map((c) => c.no)].some((v) => v?.toLowerCase().startsWith(q)) ? 0 : 1)
  return jobs.filter((j) => matches(j, q)).map((job) => ({ job, where: where(job), rank: rank(job) })).sort((a, b) => a.rank - b.rank).slice(0, limit)
}
