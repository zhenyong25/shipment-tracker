import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { isShared } from '../config'
import config from '../config?raw'
import type { JobDatabase, JobRow } from '../lib/database'
import type { SupplierInvoice } from '../lib/job'
import { applyInvoice, setupJobs } from './jobs'

/** A database in memory, with the same rules as supabase/schema.sql. */
function fakeDatabase() {
  const rows = new Map<string, JobRow>()
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))
  let down = false
  const online = async () => {
    await Promise.resolve()
    if (down) throw new Error("Can't reach the database.")
  }
  const db: JobDatabase = {
    async refresh() { await online(); return new Map(clone([...rows])) },
    async get(id) { await online(); const row = rows.get(id); return row && clone(row) },
    async insert(job) {
      await online()
      if ([...rows.values()].some((r) => r.data.jobNo === job.jobNo)) throw new Error('This job number is already used.')
      rows.set(job.id, clone({ id: job.id, version: 1, data: job }))
      return clone(rows.get(job.id)!)
    },
    async save(job, version) {
      await online()
      if (rows.get(job.id)?.version !== version) return undefined
      rows.set(job.id, clone({ id: job.id, version: version + 1, data: job }))
      return clone(rows.get(job.id)!)
    },
    async remove(id) { await online(); rows.delete(id) },
  }
  return { ...db, rows, setDown: (value: boolean) => (down = value) }
}
const invoice: SupplierInvoice = { invoiceNo: 'INV1', date: '2030-01-05', fileName: '', lines: [] }

describe('jobs in the shared database', () => {
  let db: ReturnType<typeof fakeDatabase>
  let ann: ReturnType<typeof setupJobs>
  let ben: ReturnType<typeof setupJobs>
  let id: string
  beforeEach(async () => {
    localStorage.clear()
    setActivePinia(createPinia())
    db = fakeDatabase()
    ann = setupJobs(db)
    ben = setupJobs(db)
    id = await ann.create('sea_import', 'J1')
    await ben.refresh()
  })

  it('shows a job to everyone, and keeps nothing in the browser', () => {
    expect(ben.byId(id)?.jobNo).toBe('J1')
    expect(localStorage).toHaveLength(0)
  })
  it('keeps both changes when two people edit the same job', async () => {
    await ann.update(id, (j) => (j.fields.vessel = 'STAR'))
    await ben.update(id, (j) => (j.fields.pod = 'Port Klang'))
    expect(db.rows.get(id)!.data.fields).toMatchObject({ vessel: 'STAR', pod: 'Port Klang' })
    expect(ben.byId(id)!.fields.vessel).toBe('STAR')
  })
  it('keeps quick edits by one person in order', async () => {
    const saves = ['A', 'B', 'C'].map((v) => ann.update(id, (j) => (j.fields.vessel = v)))
    expect(ann.byId(id)!.fields.vessel).toBe('C')
    await Promise.all(saves)
    expect(db.rows.get(id)!.data.fields.vessel).toBe('C')
    expect(ann.pending.value).toHaveLength(0)
  })
  it("doesn't add the same invoice twice when two people upload it", async () => {
    await ann.update(id, (j) => applyInvoice(j, invoice))
    await expect(ben.update(id, (j) => applyInvoice(j, invoice))).rejects.toThrow('already in this job')
    expect(db.rows.get(id)!.data.invoices).toHaveLength(1)
  })
  it('puts the old value back when saving fails', async () => {
    db.setDown(true)
    const saving = ann.update(id, (j) => (j.fields.vessel = 'LOST'))
    expect(ann.byId(id)!.fields.vessel).toBe('LOST')
    await expect(saving).rejects.toThrow("Can't reach")
    expect(ann.byId(id)!.fields.vessel).toBeUndefined()
    db.setDown(false)
    await ann.update(id, (j) => (j.fields.vessel = 'SAVED'))
    expect(db.rows.get(id)!.data.fields.vessel).toBe('SAVED')
  })
  it('says so when someone else deleted the job', async () => {
    await ann.remove(id)
    await expect(ben.update(id, (j) => (j.fields.vessel = 'X'))).rejects.toThrow('deleted')
    expect(ben.byId(id)).toBeUndefined()
  })
  it('keeps the jobs on screen when a refresh fails', async () => {
    db.setDown(true)
    await ben.refresh()
    expect(ben.offline.value).not.toBe('')
    expect(ben.jobs.value).toHaveLength(1)
  })
  it('ignores answers that arrive after signing out', async () => {
    const late = ben.refresh()
    ben.clear()
    await late
    expect(ben.jobs.value).toHaveLength(0)
    expect(ben.loaded.value).toBe(false)
  })
  it('moves a job from the browser once', async () => {
    const job = { ...JSON.parse(JSON.stringify(ann.byId(id))), id: crypto.randomUUID(), jobNo: 'OLD' }
    await ann.importJob(job)
    await ann.importJob(job)
    expect(db.rows.size).toBe(2)
    await expect(ann.importJob({ ...job, id: crypto.randomUUID() })).rejects.toThrow('already used')
  })
})

it('has no secret key in the published settings, and tests stay off the real database', () => {
  expect(isShared).toBe(false)
  expect(config).not.toMatch(/= '(sb_secret_|eyJ)/)
})
