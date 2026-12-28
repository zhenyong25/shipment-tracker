import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { newJob, toDateString, type CarrierInvoice, type Job } from '../lib/job'
import { JOB_TYPES, type JobType } from '../lib/jobTypes'
import { loadJobs, saveJobs } from '../lib/storage'
import { sampleJobs } from '../lib/sample'

const copy = (job: Job): Job => JSON.parse(JSON.stringify(job))
const sameText = (a = '', b = '') => a !== '' && a.trim().toLowerCase() === b.trim().toLowerCase()

export const useJobStore = defineStore('jobs', () => {
  const jobs = ref<Job[]>(loadJobs())
  /** Most recently updated first. */
  const sorted = computed(() => [...jobs.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))

  const byId = (id: string) => jobs.value.find((j) => j.id === id)
  const byBlNo = (no: string) => jobs.value.find((j) => sameText(j.fields.bookingNo, no) || sameText(j.fields.mblNo, no))
  const invoiceOwner = (no: string) => jobs.value.find((j) => j.invoices.some((i) => sameText(i.invoiceNo, no)))

  /** Saves first, so a failed save leaves what is on screen unchanged. */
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

  function create(type: JobType, jobNo: string, change: (job: Job) => void = () => {}): string {
    checkJobNo(jobNo)
    const job = newJob(type, jobNo.trim())
    change(job)
    commit([...jobs.value, job])
    return job.id
  }

  function update(id: string, change: (job: Job) => void) {
    const current = byId(id)
    if (!current) throw new Error('This job no longer exists.')
    const next = copy(current)
    change(next)
    checkJobNo(next.jobNo, id)
    next.updatedAt = new Date().toISOString()
    commit(jobs.value.map((j) => (j.id === id ? next : j)))
  }

  const remove = (id: string) => commit(jobs.value.filter((j) => j.id !== id))
  const loadSample = () => {
    if (!jobs.value.length) commit(sampleJobs())
  }

  function assertNewInvoice(no: string) {
    const owner = invoiceOwner(no)
    if (owner) throw new Error(`Invoice ${no} is already in job ${owner.jobNo}.`)
  }

  return { jobs, sorted, byId, byBlNo, invoiceOwner, assertNewInvoice, suggestJobNo, create, update, remove, loadSample }
})

const today = () => toDateString(new Date())
const tick = (job: Job, ...steps: string[]) => steps.forEach((s) => (job.steps[s] ??= today()))

/** Puts a booking's details in the job. They replace what the job had. */
export function applyBooking(job: Job, fields: Record<string, string>, fileName: string) {
  Object.assign(job.fields, fields)
  job.bookingFile = fileName
  tick(job, 'booking', 'job_sheet')
}

/** Adds an invoice's costs. Its shipment details only fill what the job leaves blank. */
export function applyInvoice(job: Job, invoice: CarrierInvoice, fields: Record<string, string>, containers: string[]) {
  job.invoices.push(invoice)
  for (const [key, value] of Object.entries(fields)) job.fields[key] ||= value
  for (const no of containers) {
    if (!job.containers.some((c) => sameText(c.no, no))) job.containers.push({ no, delivery: '', advise: '', place: '' })
  }
  // The carrier only bills a booked shipment.
  tick(job, 'booking', 'job_sheet', 'carrier_invoice')
}

export function removeInvoice(job: Job, invoiceNo: string) {
  job.invoices = job.invoices.filter((i) => i.invoiceNo !== invoiceNo)
  if (!job.invoices.length) delete job.steps.carrier_invoice
}
