import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { isShared } from '../config'
import { workOut } from '../lib/cargo'
import { files, localFiles, type StoredFile } from '../lib/files'
import { jobDatabase, type JobDatabase, type JobRow } from '../lib/database'
import { documentDate, invoiceKind, newJob, toDateString, type Job, type SupplierInvoice } from '../lib/job'
import { INVOICE_STEPS, JOB_TYPES, type JobType } from '../lib/jobTypes'
import type { ShippingDoc } from '../lib/shippingDocs'
import { loadJobs, saveJobs } from '../lib/storage'
import { sampleJobs } from '../lib/sample'

type Change = (job: Job) => void

const copy = (job: Job): Job => JSON.parse(JSON.stringify(job))
const sameText = (a = '', b = '') => a !== '' && a.trim().toLowerCase() === b.trim().toLowerCase()
const MAX_TRIES = 5

function changed(job: Job, change: Change): Job {
  const next = copy(job)
  change(next)
  workOut(next)
  next.updatedAt = new Date().toISOString()
  return next
}

/** The jobs on screen, and every way to change them. `database` is undefined when jobs are only kept in this browser. */
export function setupJobs(database?: JobDatabase) {
  const jobs = ref<Job[]>(database ? [] : loadJobs())
  /** Most recently updated first. */
  const sorted = computed(() => [...jobs.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))

  const byId = (id: string) => jobs.value.find((j) => j.id === id)
  const byBlNo = (no: string) => jobs.value.find((j) => sameText(j.fields.bookingNo, no) || sameText(j.fields.mblNo, no))
  const invoiceOwner = (no: string) => jobs.value.find((j) => j.invoices.some((i) => sameText(i.invoiceNo, no)))

  // --- Shared database ---

  /** What the database last said. */
  let rows = new Map<string, JobRow>()
  /** Changes that are on screen but not saved yet, oldest first. */
  const pending = shallowRef<{ id: string; change: Change }[]>([])
  /** Whether the jobs have been fetched since signing in. */
  const loaded = ref(false)
  /** Why the last refresh failed, or empty. */
  const offline = ref('')
  /** A failed save. Shown on every page, because people move on before the answer arrives. */
  const problem = ref('')
  /** Goes up at sign-out, so that late answers for the last user are ignored. */
  let session = 0

  /** Shows the database's jobs, with the unsaved changes on top. */
  function show() {
    const list = new Map([...rows].map(([id, row]) => [id, row.data]))
    for (const { id, change } of pending.value) {
      const job = list.get(id)
      if (!job) continue
      try {
        list.set(id, changed(job, change))
      } catch {
        // Someone else's change made this one impossible. Saving it will report that.
      }
    }
    jobs.value = [...list.values()]
  }

  /** Runs one database task at a time, so that this browser never competes with itself. */
  let queue: Promise<unknown> = Promise.resolve()
  function inTurn<T>(task: (isCurrent: () => boolean) => Promise<T>): Promise<T> {
    const mine = session
    const isCurrent = () => mine === session
    const result = queue.then(() => {
      if (!isCurrent()) throw new Error('You have been signed out.')
      return task(isCurrent)
    })
    queue = result.catch(() => {})
    return result
  }

  function refresh(): Promise<void> {
    if (!database) return Promise.resolve()
    return inTurn(async (isCurrent) => {
      try {
        const latest = await database.refresh(rows)
        if (!isCurrent()) return
        const same = loaded.value && latest.size === rows.size && [...latest].every(([id, r]) => rows.get(id)?.version === r.version)
        rows = latest
        if (!same) show()
        loaded.value = true
        offline.value = ''
      } catch (e) {
        if (isCurrent()) offline.value = (e as Error).message
      }
    }).catch(() => {})
  }

  /** Forgets everything, so that the next person to sign in here doesn't see it. */
  function clear() {
    session++
    rows = new Map()
    pending.value = []
    jobs.value = []
    loaded.value = false
    offline.value = ''
    problem.value = ''
  }

  /** Makes a change on the newest version of a job. If someone else just changed it, tries again on top of theirs. */
  async function saveShared(db: JobDatabase, id: string, change: Change) {
    const entry = { id, change }
    pending.value = [...pending.value, entry]
    show()
    try {
      await inTurn(async (isCurrent) => {
        for (let tries = 0; tries < MAX_TRIES; tries++) {
          const row = rows.get(id)
          if (!row) throw new Error('Someone else deleted this job.')
          const saved = await db.save(changed(row.data, change), row.version)
          const latest = saved ?? (await db.get(id))
          if (!isCurrent()) return
          if (latest) rows.set(id, latest)
          else rows.delete(id)
          if (saved) return
        }
        throw new Error('Other people are changing this job right now. Try again.')
      })
    } finally {
      pending.value = pending.value.filter((p) => p !== entry)
      show()
    }
  }

  async function insert(job: Job) {
    if (!database) return commit([...jobs.value, job])
    await inTurn(async (isCurrent) => {
      const row = await database.insert(job)
      if (!isCurrent()) return
      rows.set(row.id, row)
      show()
    }).catch((e) => {
      refresh() // The number may be taken by a job this browser hasn't seen yet.
      throw e
    })
  }

  // --- Both ---

  /** For jobs kept in this browser. Saves first, so a failed save leaves what is on screen unchanged. */
  function commit(next: Job[]) {
    saveJobs(next)
    jobs.value = next
  }

  function checkJobNo(jobNo: string, exceptId?: string) {
    if (!jobNo.trim()) throw new Error('Enter a job number.')
    if (jobs.value.some((j) => j.id !== exceptId && sameText(j.jobNo, jobNo))) throw new Error(`Job number ${jobNo} is already used.`)
  }

  /** For example SE-2612-001: type, year and month, then a running number. */
  function suggestJobNo(type: JobType, now = new Date()): string {
    const start = `${JOB_TYPES[type].prefix}-${toDateString(now).slice(2, 7).replace('-', '')}-`
    const used = jobs.value.filter((j) => j.jobNo.startsWith(start)).map((j) => Number(j.jobNo.slice(start.length)) || 0)
    return start + String(Math.max(0, ...used) + 1).padStart(3, '0')
  }

  async function create(type: JobType, jobNo: string, change: Change = () => {}): Promise<string> {
    checkJobNo(jobNo)
    const job = newJob(type, jobNo.trim())
    change(job)
    workOut(job)
    await insert(job)
    return job.id
  }

  /** `change` may run more than once, each time on a fresh copy of the job. */
  async function update(id: string, change: Change) {
    const current = byId(id)
    if (!current) throw new Error('This job no longer exists.')
    const next = changed(current, change)
    checkJobNo(next.jobNo, id)
    if (database) await saveShared(database, id, change)
    else commit(jobs.value.map((j) => (j.id === id ? next : j)))
  }

  async function remove(id: string) {
    if (!database) return commit(jobs.value.filter((j) => j.id !== id))
    await inTurn(async (isCurrent) => {
      await database.remove(id)
      if (!isCurrent()) return
      rows.delete(id)
      show()
    })
  }

  /** Copies a job that was kept in this browser to the shared database. */
  async function importJob(job: Job) {
    if (byId(job.id)) return
    checkJobNo(job.jobNo)
    for (const f of job.files ?? []) await files.put(f.id, await localFiles.get(f.id))
    await insert(copy(job))
  }

  const loadSample = () => {
    if (!database && !jobs.value.length) commit(sampleJobs())
  }

  function assertNewInvoice(no: string) {
    const owner = invoiceOwner(no)
    if (owner) throw new Error(`Invoice ${no} is already in job ${owner.jobNo}.`)
  }

  return {
    jobs, sorted, pending, loaded, offline, problem,
    byId, byBlNo, checkJobNo, invoiceOwner, assertNewInvoice, suggestJobNo, create, update, remove, importJob, loadSample, refresh, clear,
  }
}

export const useJobStore = defineStore('jobs', () => setupJobs(isShared ? jobDatabase : undefined))

const today = () => toDateString(new Date())
/**
 * Ticks the steps that belong to this type of job, with the date of the document behind each one.
 * A document's date replaces the date of a step it proves. Other steps keep the date they have.
 */
function tick(job: Job, steps: string[], proves = (_step: string) => true) {
  for (const { id } of JOB_TYPES[job.type].steps) {
    if (!steps.includes(id)) continue
    const date = documentDate(job, id)
    if (date && proves(id)) job.steps[id] = date
    else job.steps[id] ??= date || today()
  }
}
const isInvoiceStep = (step: string) => step.endsWith('_invoice')

/** Puts a booking's details in the job. They replace what the job had. */
export function applyBooking(job: Job, fields: Record<string, string>, fileName: string, date = '') {
  Object.assign(job.fields, fields)
  job.bookingFile = fileName
  job.bookingDate = date
  tick(job, ['booking', 'job_sheet', 'im_job_sheet'])
}

function addContainers(job: Job, numbers: string[]) {
  for (const no of numbers) {
    if (!job.containers.some((c) => sameText(c.no, no))) job.containers.push({ no, seal: '', delivery: '', advise: '', place: '' })
  }
}

/** Adds an invoice's costs. Its shipment details only fill what the job leaves blank. */
export function applyInvoice(job: Job, invoice: SupplierInvoice, fields: Record<string, string> = {}, containers: string[] = []) {
  if (job.invoices.some((i) => sameText(i.invoiceNo, invoice.invoiceNo))) throw new Error(`Invoice ${invoice.invoiceNo} is already in this job.`)
  job.invoices.push(invoice)
  for (const [key, value] of Object.entries(fields)) job.fields[key] ||= value
  addContainers(job, containers)
  tick(job, INVOICE_STEPS[invoiceKind(invoice)], isInvoiceStep)
}

/** Adds a BL, arrival notice, packing list, Form E or commercial invoice to an import job. */
export function applyShippingDoc(job: Job, doc: ShippingDoc, fileName: string) {
  for (const [key, value] of Object.entries(doc.fields)) {
    // The arrival notice has the latest ETA. Anything else only fills what is blank.
    if (doc.docType === 'noa' && key === 'etaPod') job.fields[key] = value
    else job.fields[key] ||= value
  }
  if (doc.blNo) job.fields.mblNo ||= doc.blNo
  addContainers(job, doc.containers)

  const others = (job.received ?? []).filter((d) => d.type !== doc.docType || d.refNo !== doc.refNo)
  job.received = [...others, { type: doc.docType, refNo: doc.refNo, fileName, date: today(), docDate: doc.date }]
  const has = (type: ShippingDoc['docType']) => job.received!.some((d) => d.type === type)
  if (doc.docType === 'bl') tick(job, ['im_bl', 'im_job_sheet'])
  if (doc.docType === 'noa') tick(job, doc.fields.etaPod ? ['im_noa', 'im_eta'] : ['im_noa'])
  if (has('commercial_invoice') && has('packing_list')) tick(job, ['im_inv_pkl'])
}

/** Puts right the steps of a job from before document dates were kept. `dates` has the dates just read, by `docId`. */
export function applyDocDates(job: Job, dates: Map<string, string>, bookingDate?: string) {
  for (const d of job.received ?? []) d.docDate ??= dates.get(docId(d))
  job.bookingDate ??= bookingDate
  for (const { id } of JOB_TYPES[job.type].steps) {
    const old = job.steps[id]
    const date = documentDate(job, id)
    // A haulier may be arranged, or a booking made, before the invoice that also proves it.
    const proven = !['haulier', 'im_transport'].includes(id) && (!['booking', 'job_sheet'].includes(id) || !!job.bookingDate)
    if (!old || !date || date === old || !proven) continue
    job.steps[id] = date
    if (!isInvoiceStep(id)) continue
    // Steps that the invoice ticked at the same moment have the same wrong date.
    for (const steps of Object.values(INVOICE_STEPS)) {
      if (steps.includes(id)) for (const s of steps) if (job.steps[s] === old) job.steps[s] = documentDate(job, s) || old
    }
  }
}
export const docId = (d: { type: string; refNo: string }) => `${d.type} ${d.refNo}`

export function removeInvoice(job: Job, invoiceNo: string) {
  const removed = job.invoices.find((i) => i.invoiceNo === invoiceNo)
  if (!removed) return
  job.invoices = job.invoices.filter((i) => i !== removed)
  const kind = invoiceKind(removed)
  const steps = INVOICE_STEPS[kind].filter(isInvoiceStep)
  if (job.invoices.some((i) => invoiceKind(i) === kind)) return tick(job, steps.filter((s) => job.steps[s]))
  // Only the "invoice received" steps are undone. The work itself still happened.
  for (const step of steps) delete job.steps[step]
}

/** Lists a PDF in the job. The same one is only listed once. */
export function addFile(job: Job, file: StoredFile) {
  if (!job.files?.some((f) => f.id === file.id || f.hash === file.hash)) job.files = [...(job.files ?? []), file]
}
export const removeFile = (job: Job, id: string) => { 
  job.files = job.files?.filter((f) => f.id !== id)
  if (job.share) job.share.files = job.share.files.filter((f) => f.id !== id)
}
