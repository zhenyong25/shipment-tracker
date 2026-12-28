import { isShared } from '../config'
import { company } from './company'
import { explain } from './database'
import { FILE_KINDS, type StoredFile } from './files'
import type { Job } from './job'
import type { JobType } from './jobTypes'
import { loadJobs } from './storage'
import { supabase } from './supabase'
import { isImport } from './jobTypes'

/** A document that customers may open. The link is made when it is shared, and stops working by itself. */
export interface SharedFile { id: string; label: string; url: string; until: string }
/** Set while a job can be followed by anyone who has its link. */
export interface Share { token: string; since: string; files: SharedFile[] }

/** What a customer sees. The function `track` in supabase/schema.sql builds the same thing: change both together. */
export interface PublicJob {
  jobNo: string; type: JobType; completed: boolean
  fields: Partial<Record<(typeof PUBLIC_FIELDS)[number], string>>
  steps: Record<string, string>
  containers: string[]
  files: { label: string; url: string }[]
  company: { name?: string; details?: string }
}
export const PUBLIC_FIELDS = ['vessel', 'pol', 'pod', 'etdPol', 'etaPod', 'mblNo', 'hblNo', 'bookingNo', 'volume'] as const
export const PUBLIC_STEPS = ['booking', 'haulier', 'si', 'bl', 'im_bl', 'im_noa', 'im_inv_pkl', 'im_k1', 'im_duty', 'im_transport']
const pick = (from: Record<string, string>, keys: readonly string[]) => Object.fromEntries(Object.entries(from).filter(([k]) => keys.includes(k)))

export function publicJob(j: Job, now = new Date()): PublicJob {
  return {
    jobNo: j.jobNo, type: j.type, completed: j.completed, fields: pick(j.fields, PUBLIC_FIELDS), steps: pick(j.steps, PUBLIC_STEPS),
    containers: j.containers.map((c) => c.no).filter(Boolean),
    files: (j.share?.files ?? []).filter((f) => Date.parse(f.until) > now.getTime()).map(({ label, url }) => ({ label, url })),
    company: { name: company.value.name, details: company.value.details },
  }
}

export const FILE_DAYS = 60
/** Supplier invoices show what we pay, so they can't be shared. */
export const canShareFile = (f: StoredFile) => FILE_KINDS[f.kind].group !== 'invoice'

/** 192 random bits, so that a link can't be guessed. */
export function newToken(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_')
}
export const trackUrl = (token: string) => `${location.origin}/track/${token}`

const NOT_SET_UP = "Tracking links aren't set up yet. The person who manages this app has to run supabase/schema.sql in Supabase again."
/** The job behind a link, or undefined when the link is wrong or was stopped. */
export async function fetchTracking(token: string): Promise<PublicJob | undefined> {
  if (!isShared) {
    const job = loadJobs().find((j) => j.share?.token === token)
    return job && publicJob(job)
  }
  const { data, error } = await supabase().rpc('track', { token })
  if (error) throw error.code === 'PGRST202' ? new Error(NOT_SET_UP) : explain(error)
  return (data as PublicJob | null) ?? undefined
}

export interface Milestone { label: string; done: boolean; date: string }
/** The shipment in the customer's words. */
export function milestones(j: PublicJob, today: string): Milestone[] {
  const step = (label: string, id: string): Milestone => ({ label, done: !!j.steps[id] || j.completed, date: j.steps[id] ?? '' })
  const day = (label: string, date = ''): Milestone => ({ label, done: j.completed || (!!date && date.slice(0, 10) <= today), date: date.slice(0, 10) })
  const list = isImport(j.type)
    ? [day('Left origin', j.fields.etdPol), step('Arrival notice received', 'im_noa'), day('Arrived', j.fields.etaPod), step('Customs papers prepared', 'im_k1'), step('Duty paid', 'im_duty'), step('Delivery arranged', 'im_transport')]
    : [step('Booked', 'booking'), step('Haulage arranged', 'haulier'), step('Shipping papers sent', 'si'), day('Left origin', j.fields.etdPol), step('Bill of lading confirmed', 'bl'), day('Arrived', j.fields.etaPod)]
  return [...list, { label: 'Completed', done: j.completed, date: '' }]
}
