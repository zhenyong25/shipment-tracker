import { permitProblems } from './customs'
import { freeText, hasFreeTime, urgentContainers } from './freeTime'
import { formatDate, nextStep, toDateString, type Job } from './job'
import { isImport, JOB_TYPES } from './jobTypes'
import { billStep, daysSince, isReadyToBill } from './money'

export type TaskKind = 'free' | 'late' | 'arriving' | 'bill'
export interface Task {
  kind: TaskKind
  /** late: past its time. soon: needs doing now. info: good to know. */
  tone: 'late' | 'soon' | 'info'
  text: string
  /** The tab of the job page where it is dealt with. */
  tab?: string
  /** The smaller, the more urgent. */
  days: number
  /** What one click does, and how to take it back. */
  action?: { label: string; done: string; change: (job: Job) => void; undo: (job: Job) => void }
}
/** A job with every reason to look at it, the most urgent first. */
export interface TodayRow { job: Job; tasks: Task[] }

/** The day by which a step has to be done, and how many days before that it shows up here. */
const DEADLINES: { step: string; name: string; by: (j: Job) => string | undefined; lead: number }[] = [
  { step: 'haulier', name: 'Haulier', by: (j) => j.fields.closing || j.fields.etdPol, lead: 3 },
  { step: 'si', name: 'SI', by: (j) => j.fields.siCutoff || j.fields.etdPol, lead: 3 },
  { step: 'im_noa', name: 'Notice of arrival', by: (j) => j.fields.etaPod, lead: 3 },
  { step: 'im_k1', name: 'K1', by: (j) => j.fields.etaPod, lead: 3 },
  { step: 'im_transport', name: 'Transport', by: (j) => j.fields.etaPod, lead: 1 },
]
/** How long before the ETA or ETD a missing permit shows up. */
const PERMIT_DAYS = 14
/** How long a new ETA from the carrier shows up. */
const MOVED_DAYS = 2
export const ARRIVING_DAYS = 7
const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)

/** Ticks a step today, and can take back only its own tick. */
function tickAction(step: string, label: string, done: string): Task['action'] {
  const date = toDateString(new Date())
  return { label, done, change: (j) => { j.steps[step] ??= date }, undo: (j) => { if (j.steps[step] === date) delete j.steps[step] } }
}

function tasksOf(job: Job, now: Date): Task[] {
  const tasks: Task[] = []
  const urgent = urgentContainers(job, now).sort((a, b) => a.left - b.left)
  if (urgent.length) {
    const [first] = urgent
    const date = toDateString(new Date())
    const only = urgent.length === 1 ? first!.container.no : undefined
    tasks.push({
      kind: 'free', tone: first!.state === 'over' ? 'late' : 'soon', days: first!.left - 1,
      text: `${only || `${urgent.length} containers`}: ${freeText(first!).toLowerCase()}`,
      action: only ? {
        label: 'Empty returned', done: `${only} is marked as returned.`,
        change: (j) => { for (const c of j.containers) if (c.no === only) c.returned ||= date },
        undo: (j) => { for (const c of j.containers) if (c.no === only) delete c.returned },
      } : undefined,
    })
  }
  const sent = job.einvoice
  if (sent?.live && (sent.status === 'Invalid' || sent.status === 'Sending')) {
    tasks.push({ kind: 'late', tone: 'late', days: 0, tab: 'costing', text: sent.status === 'Invalid' ? `LHDN refused e-invoice ${sent.no}` : `Check whether e-invoice ${sent.no} arrived at LHDN` })
  }
  if (!job.completed) {
    for (const { step, name, by, lead } of DEADLINES) {
      const date = by(job)
      if (!date || job.steps[step] || !JOB_TYPES[job.type].steps.some((s) => s.id === step)) continue
      const left = -daysSince(date, now)
      if (left > lead) continue
      tasks.push({
        kind: 'late', tone: left < 0 ? 'late' : 'soon', days: left,
        text: left < 0 ? `${name} is ${-left} ${left === -1 ? 'day' : 'days'} late` : `${name} is due ${inDays(left)}`,
        action: tickAction(step, `${name} done`, `${name} is done for ${job.jobNo}.`),
      })
    }
    const moved = job.live?.moved
    if (moved && !job.live!.arrived && daysSince(moved.on, now) <= MOVED_DAYS) {
      tasks.push({ kind: 'late', tone: moved.to > moved.from ? 'late' : 'soon', days: 0, tab: 'sheet', text: `ETA moved from ${formatDate(moved.from)} to ${formatDate(moved.to)}` })
    }
    const travels = isImport(job.type) ? job.fields.etaPod : job.fields.etdPol
    const permits = travels && -daysSince(travels, now) <= PERMIT_DAYS ? permitProblems(job) : []
    if (permits.length) {
      const days = -daysSince(travels!, now)
      tasks.push({ kind: 'late', tone: days < 0 ? 'late' : 'soon', days, tab: 'customs', text: permits.length === 1 ? permits[0]! : `${permits.length} permits are missing or run out` })
    }
    const left = isImport(job.type) && job.fields.etaPod ? -daysSince(job.fields.etaPod, now) : -1
    if (left >= 0 && left <= ARRIVING_DAYS) {
      const next = nextStep(job)
      const missing = hasFreeTime(job) && job.freeDays === undefined ? ', free days not set' : ''
      tasks.push({
        kind: 'arriving', tone: 'info', days: left, text: `Arrives ${inDays(left)}${missing}`,
        action: next && next.id !== billStep(job) ? tickAction(next.id, `Done: ${next.label}`, `${next.label} is done for ${job.jobNo}.`) : undefined,
      })
    }
  }
  if (isReadyToBill(job)) tasks.push({ kind: 'bill', tone: 'info', days: 100, text: 'Ready to bill', action: tickAction(billStep(job), 'Mark billed', `${job.jobNo} is marked as billed.`) })
  return tasks.sort(byUrgency)
}
const TONES = { late: 0, soon: 1, info: 2 }
const byUrgency = (a: Task, b: Task) => TONES[a.tone] - TONES[b.tone] || a.days - b.days

/** Every job that needs someone, one row each, the most urgent first. With a kind, that reason comes first. */
export function todayRows(jobs: Job[], now = new Date(), kind?: TaskKind): TodayRow[] {
  return jobs.map((job) => ({ job, tasks: tasksOf(job, now) }))
    .filter((r) => r.tasks.some((t) => !kind || t.kind === kind))
    .map((r) => ({ ...r, tasks: kind ? [...r.tasks].sort((a, b) => Number(b.kind === kind) - Number(a.kind === kind)) : r.tasks }))
    .sort((a, b) => byUrgency(a.tasks[0]!, b.tasks[0]!) || a.job.jobNo.localeCompare(b.job.jobNo))
}

/** Arrivals of imports and departures of exports in the next seven days. */
export function week(jobs: Job[], now = new Date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
    const date = toDateString(day)
    const on = (field: string, wanted: boolean) => jobs.filter((j) => !j.completed && JOB_TYPES[j.type].steps.length && isImport(j.type) === wanted && j.fields[field]?.slice(0, 10) === date)
    return { day, date, arrivals: on('etaPod', true), departures: on('etdPol', false) }
  })
}
