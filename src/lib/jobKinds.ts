import type { Job } from './job'
import { EXPORT_STEPS, IMPORT_STEPS, JOB_TYPE_IDS, isImport, type JobType } from './jobTypes'
import { hasVoyage } from './voyage'

/** Imports and exports are worked on separately. Transport and warehouse jobs are neither. */
export type JobKind = 'import' | 'export' | 'other'
export const KINDS: JobKind[] = ['import', 'export', 'other']
export const kindOf = (job: Pick<Job, 'type'>): JobKind => (!hasVoyage(job as Job) ? 'other' : isImport(job.type) ? 'import' : 'export')
export const STEPS_OF = { import: IMPORT_STEPS, export: EXPORT_STEPS, other: [] }
export const typesOf = (kind: JobKind): JobType[] => JOB_TYPE_IDS.filter((type) => kindOf({ type }) === kind)

/** Which kind to show: the one asked for, else the one a filter belongs to, else the last one used, else one that has jobs. */
export function pickKind(asked: { show?: string; type?: string; next?: string }, last: string | null, jobs: Job[]): JobKind {
  const has = (k: JobKind) => jobs.some((j) => kindOf(j) === k)
  return KINDS.find((k) => k === asked.show)
    ?? KINDS.find((k) => typesOf(k).includes(asked.type as JobType) || STEPS_OF[k].some((s) => s.id === asked.next))
    ?? KINDS.find((k) => k === last && has(k))
    ?? KINDS.find(has)
    ?? 'import'
}
