import type { Customer } from './customers'
import { explain } from './database'
import type { Quote, Rate } from './quotes'
import { supabase } from './supabase'

/** What is kept beside the jobs, one row each. */
export interface Records { quote: Quote; rate: Rate; customer: Customer }
export type RecordKind = keyof Records
export interface RecordRow<K extends RecordKind = RecordKind> { id: string; kind: K; version: number; data: Records[K] }

export interface RecordDatabase {
  all(): Promise<RecordRow[]>
  insert(kind: RecordKind, data: { id: string }): Promise<RecordRow>
  /** Returns undefined when someone else changed or deleted it since `version`. */
  save(data: { id: string }, version: number): Promise<RecordRow | undefined>
  remove(id: string): Promise<void>
}

/** The shared database has no place for these yet. */
export class NotSetUp extends Error {
  constructor() { super('The shared database needs an update first: run supabase/schema.sql in Supabase again.') }
}
const ROW = 'id, kind, version, data'
const PAGE = 500
function fail(error: { code?: string; message: string }): never {
  if (error.code === '42P01' || error.code === 'PGRST205') throw new NotSetUp()
  if (error.code === '23505') throw new Error('That number or name is already used. Someone may have just taken it.')
  throw explain(error)
}
const table = () => supabase().from('records')

export const recordDatabase: RecordDatabase = {
  async all() {
    const rows: RecordRow[] = []
    for (;;) {
      let query = table().select(ROW).order('id').limit(PAGE)
      const last = rows.at(-1)
      if (last) query = query.gt('id', last.id)
      const { data, error } = await query
      if (error) fail(error)
      if (!data.length) return rows
      rows.push(...(data as unknown as RecordRow[]))
    }
  },
  async insert(kind, record) {
    const { data, error } = await table().insert({ id: record.id, kind, data: record }).select(ROW).single()
    if (error) fail(error)
    return data as unknown as RecordRow
  },
  async save(record, version) {
    const { data, error } = await table().update({ data: record }).eq('id', record.id).eq('version', version).select(ROW).maybeSingle()
    if (error) fail(error)
    return (data as unknown as RecordRow | null) ?? undefined
  },
  async remove(id) {
    const { error } = await table().delete().eq('id', id)
    if (error) fail(error)
  },
}

const KEY = 'shipment-tracker:records:v1'
const load = (): RecordRow[] => {
  try {
    const rows = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}
const store = (rows: RecordRow[]) => localStorage.setItem(KEY, JSON.stringify(rows))
/** For when there is no shared database. */
export const localRecords: RecordDatabase = {
  async all() { return load() },
  async insert(kind, data) {
    const row = { id: data.id, kind, version: 1, data } as RecordRow
    store([...load(), row])
    return row
  },
  async save(data, version) {
    const rows = load()
    const at = rows.findIndex((r) => r.id === data.id && r.version === version)
    if (at < 0) return undefined
    rows[at] = { ...rows[at]!, version: version + 1, data: data as Quote }
    store(rows)
    return rows[at]
  },
  async remove(id) { store(load().filter((r) => r.id !== id)) },
}
