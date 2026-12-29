import { customer, money, round2, sum, toDateString, totals, type Job } from './job'
import type { TaxParty } from './einvoice'
import type { Draft } from './outgoing'
import { billStep, daysSince, isBilled, plain } from './money'

/** What we know of a customer beyond their jobs. Matched by name, however it is written. */
export interface Customer { id: string; name: string; contact?: string; email?: string; phone?: string; address?: string; notes?: string; /** The most they may owe, in RM. */ limit?: number; termDays?: number; /** For e-invoices. */ tax?: TaxParty; createdBy?: string; updatedBy?: string }
/** What a customer was charged, as on the invoice made here. With SST. */
export interface Bill { no: string; date: string; amount: number; /** How much of it is SST. */ sst?: number; /** The invoice as it was printed. */ draft?: Draft }
/** Money that came in for a job. */
export interface Receipt { id: string; date: string; amount: number; ref?: string }

export const DEFAULT_TERM = 30
export const BUCKETS = ['0 to 30 days', '31 to 60', '61 to 90', 'Over 90'] as const

export interface Owed {
  job: Job; date: string; days: number
  /** Undefined while the selling price or USD rate isn't known. */
  total: number | undefined
  received: number; owed: number; bucket: number; overdue: boolean
}
/** A billed job, or undefined when it isn't billed. */
export function owedOn(job: Job, term = DEFAULT_TERM, now = new Date()): Owed | undefined {
  if (!isBilled(job)) return undefined
  const date = (job.bill?.date || job.steps[billStep(job)] || toDateString(new Date(job.updatedAt))).slice(0, 10)
  const total = job.bill?.amount ?? (totals(job).selling || undefined)
  const received = sum((job.receipts ?? []).map((r) => r.amount))
  const days = daysSince(date, now)
  const owed = total === undefined ? 0 : Math.max(0, round2(total - received))
  return { job, date, days, total, received, owed, bucket: days > 90 ? 3 : days > 60 ? 2 : days > 30 ? 1 : 0, overdue: owed > 0 && days > term }
}

export interface Account {
  name: string; info?: Customer; term: number; jobs: Job[]
  /** Billed and not fully paid, oldest first. */
  open: Owed[]; /** Billed, but for how much isn't known. */ unknown: Owed[]; paid: Owed[]
  owed: number; overdue: number; buckets: number[]; /** Priced, but not billed yet. */ unbilled: number; /** Over the limit with what isn't billed yet. */ over: number
}
/** Every customer, those who owe the most first. */
export function accounts(jobs: Job[], known: Customer[], now = new Date()): Account[] {
  const groups = new Map<string, { name: string; info?: Customer; jobs: Job[] }>()
  for (const info of known) groups.set(plain(info.name), { name: info.name, info, jobs: [] })
  for (const job of jobs) {
    const name = customer(job).trim()
    if (!plain(name)) continue
    const group = groups.get(plain(name)) ?? { name, jobs: [] }
    group.jobs.push(job)
    groups.set(plain(name), group)
  }
  return [...groups.values()].map(({ name, info, jobs: own }) => {
    const term = info?.termDays ?? DEFAULT_TERM
    const billed = own.map((j) => owedOn(j, term, now)).filter((o) => o !== undefined).sort((a, b) => a.date.localeCompare(b.date))
    const open = billed.filter((o) => o.owed > 0)
    const owed = sum(open.map((o) => o.owed))
    const unbilled = sum(own.filter((j) => !isBilled(j)).map((j) => totals(j).selling ?? 0))
    return {
      name, info, term, jobs: own, open, unknown: billed.filter((o) => o.total === undefined), paid: billed.filter((o) => o.total !== undefined && !o.owed), owed, unbilled,
      overdue: sum(open.filter((o) => o.overdue).map((o) => o.owed)), buckets: BUCKETS.map((_, i) => sum(open.filter((o) => o.bucket === i).map((o) => o.owed))),
      over: info?.limit === undefined ? 0 : Math.max(0, round2(owed + unbilled - info.limit)),
    }
  }).sort((a, b) => b.owed - a.owed || a.name.localeCompare(b.name))
}
export const accountOf = (name: string, jobs: Job[], known: Customer[], now = new Date()) => (plain(name) ? accounts(jobs, known, now).find((a) => plain(a.name) === plain(name)) : undefined)

/** Said before a new job for a customer who is over their limit. Empty when there is nothing to say. */
export function creditWarning(name: string, jobs: Job[], known: Customer[], now = new Date()): string {
  const a = accountOf(name, jobs, known, now)
  if (!a?.over) return ''
  const parts = [`They owe RM ${money(a.owed)}`, a.unbilled && `RM ${money(a.unbilled)} is not billed yet`, a.overdue && `RM ${money(a.overdue)} is overdue`].filter(Boolean)
  return `${parts.join(', ')}. Their limit is RM ${money(a.info!.limit!)}.`
}
