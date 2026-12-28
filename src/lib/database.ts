import type { Job } from './job'
import { supabase } from './supabase'

/** A job as the database has it. The version goes up with every change. */
export interface JobRow { id: string; version: number; data: Job }

/** The database calls the job store needs. Tests replace these with their own. */
export interface JobDatabase {
  /** Brings `known` up to date: fetches new and changed jobs, and drops deleted ones. */
  refresh(known: Map<string, JobRow>): Promise<Map<string, JobRow>>
  get(id: string): Promise<JobRow | undefined>
  insert(job: Job): Promise<JobRow>
  /** Saves only if nobody else changed the job since `version`. Returns undefined if they did. */
  save(job: Job, version: number): Promise<JobRow | undefined>
  remove(id: string): Promise<void>
}

const PAGE = 500
const BATCH = 100
const ROW = 'id, version, data'

interface Failure { code?: string; message: string }

/** Turns a database error into something a person can act on. */
export function explain({ code, message }: Failure): Error {
  if (code === '23505') return new Error('This job number is already used. Someone may have just taken it.')
  if (code === '42501') return new Error("Your account isn't allowed to do this.")
  if (code === 'PGRST301' || code === 'PGRST303') return new Error('Your login has expired. Sign out and in again.')
  if (/fetch|network|timed? ?out|abort/i.test(message)) return new Error("Can't reach the database. Check your internet connection.")
  return new Error(message)
}

const table = () => supabase().from('jobs')

/** Reads every row. The server limits how many it returns at once, so this asks until there are none left. */
async function readAll<T extends { id: string }>(columns: string): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    let query = table().select(columns).order('id').limit(PAGE)
    const last = rows.at(-1)
    if (last) query = query.gt('id', last.id)
    const { data, error } = await query
    if (error) throw explain(error)
    if (!data.length) return rows
    rows.push(...(data as unknown as T[]))
  }
}

export const jobDatabase: JobDatabase = {
  async refresh(known) {
    if (!known.size) return new Map((await readAll<JobRow>(ROW)).map((r) => [r.id, r]))
    const current = await readAll<{ id: string; version: number }>('id, version')
    const changed = current.filter((r) => known.get(r.id)?.version !== r.version).map((r) => r.id)
    const fetched = new Map<string, JobRow>()
    for (let i = 0; i < changed.length; i += BATCH) {
      const { data, error } = await table().select(ROW).in('id', changed.slice(i, i + BATCH))
      if (error) throw explain(error)
      for (const row of data as JobRow[]) fetched.set(row.id, row)
    }
    const rows = current.map((r) => fetched.get(r.id) ?? known.get(r.id)).filter((r) => r !== undefined)
    return new Map(rows.map((r) => [r.id, r]))
  },
  async get(id) {
    const { data, error } = await table().select(ROW).eq('id', id).maybeSingle()
    if (error) throw explain(error)
    return (data as JobRow | null) ?? undefined
  },
  async insert(job) {
    const { data, error } = await table().insert({ id: job.id, data: job }).select(ROW).single()
    if (error) throw explain(error)
    return data as JobRow
  },
  async save(job, version) {
    const { data, error } = await table().update({ data: job }).eq('id', job.id).eq('version', version).select(ROW).maybeSingle()
    if (error) throw explain(error)
    return (data as JobRow | null) ?? undefined
  },
  async remove(id) {
    const { error } = await table().delete().eq('id', id)
    if (error) throw explain(error)
  },
}
