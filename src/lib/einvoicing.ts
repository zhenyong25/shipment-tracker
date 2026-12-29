import { ref } from 'vue'
import { isShared } from '../config'
import { useJobStore } from '../stores/jobs'
import type { Company } from './company'
import type { Customer } from './customers'
import { buildInvoice, maySend, type EInvoice, type TaxParty } from './einvoice'
import type { Job } from './job'
import { supabase } from './supabase'

/** unknown: not asked yet. off: there are no MyInvois keys yet. test: LHDN's test system, without legal meaning. */
export const einvoiceState = ref<'unknown' | 'off' | 'test' | 'live'>('unknown')

/** LHDN, or our own part before it, surely didn't accept it. */
class Refused extends Error {}
async function call<T>(path: string, body?: object): Promise<T> {
  const { data } = await supabase().auth.getSession()
  const reply = await fetch(`/api/einvoice${path}`, {
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
  })
  if (!reply.headers.get('Content-Type')?.includes('json')) throw new Refused('E-invoicing only works on the published app.')
  const answer = (await reply.json()) as T & { error?: string; refused?: boolean }
  if (reply.ok) return answer
  // 401 comes from our own part, before anything is sent.
  throw new (answer.refused || reply.status === 401 ? Refused : Error)(answer.error ?? 'LHDN could not be asked.')
}
export async function checkEinvoiceState() {
  if (!isShared) return void (einvoiceState.value = 'off')
  einvoiceState.value = await call<{ on: boolean; live: boolean }>('').then((a) => (a.on ? (a.live ? 'live' : 'test') : 'off'), () => 'off')
}

type Told = Pick<EInvoice, 'uuid' | 'submission' | 'longId' | 'validatedAt' | 'reason' | 'errors'> & { status: EInvoice['status'] }
/** Changes the e-invoice of a job, unless it is about another one by now. */
const note = (jobId: string, sentAt: string, change: Partial<EInvoice>) => useJobStore().update(jobId, (j) => {
  if (j.einvoice?.sentAt !== sentAt) return
  const next = { ...j.einvoice, ...change }
  j.einvoice = JSON.parse(JSON.stringify(next))
})

export async function sendInvoice(job: Job, us: Company, customer: Customer) {
  const store = useJobStore()
  const live = einvoiceState.value === 'live'
  const now = new Date()
  const sentAt = now.toISOString()
  const bill = JSON.parse(JSON.stringify(job.bill!)) as NonNullable<Job['bill']>
  const document = buildInvoice(bill, us, customer, now)
  // Kept first. Then nobody sends it a second time, also when the answer gets lost.
  await store.update(job.id, (j) => {
    if (j.einvoice?.sentAt === sentAt) return
    if (!maySend(j, live) || j.bill?.no !== bill.no || j.bill.amount !== bill.amount) throw new Error('Someone else just sent or changed this invoice.')
    j.einvoice = { live, no: bill.no, amount: bill.amount, status: 'Sending', sentAt }
  })
  try {
    const { uuid, submission } = await call<{ uuid: string; submission: string }>('', { live, no: bill.no, document })
    await note(job.id, sentAt, { status: 'Submitted', uuid, submission })
  } catch (e) {
    if (!(e instanceof Refused)) throw new Error(`It isn't clear whether the invoice arrived. Choose “Check now” before you do anything else. ${(e as Error).message}`)
    await note(job.id, sentAt, { status: 'Invalid', errors: [e.message] })
    return
  }
  await wait(job.id)
}
/** LHDN needs a few seconds to check an invoice. */
async function wait(jobId: string) {
  for (const seconds of [3, 4, 5, 8]) {
    await new Promise((r) => setTimeout(r, seconds * 1000))
    const e = useJobStore().byId(jobId)?.einvoice
    if (e?.status !== 'Submitted') return
    await lookUp(jobId).catch(() => {}) // It is with LHDN. "Check now" asks again, and says what is wrong.
  }
}
/** Asks LHDN what became of the e-invoice of a job. */
export async function lookUp(jobId: string) {
  const e = useJobStore().byId(jobId)?.einvoice
  if (!e) return
  if (!e.submission) {
    const { found } = await call<{ found: Told | null }>(`/find?${new URLSearchParams({ live: String(e.live), no: e.no, since: e.sentAt })}`)
    if (found) return note(jobId, e.sentAt, found)
    if (Date.now() - +new Date(e.sentAt) < 10 * 60_000) throw new Error('LHDN has not received it so far. Check again 10 minutes after sending. If it is still not there, you can send it again.')
    return note(jobId, e.sentAt, { status: 'Invalid', errors: ['It never arrived at LHDN. You can send it again.'] })
  }
  const told = await call<Told>(`/submission/${e.submission}?live=${e.live}`)
  const now = useJobStore().byId(jobId)?.einvoice
  if (told.status !== now?.status || (told.longId && told.longId !== now.longId)) await note(jobId, e.sentAt, told)
}
export async function cancelInvoice(job: Job, reason: string) {
  const e = job.einvoice!
  await call('/cancel', { live: e.live, uuid: e.uuid, reason })
  await note(job.id, e.sentAt, { status: 'Cancelled', reason })
}
/** Whether LHDN knows this TIN with this registration number. */
export const checkTin = async (p: TaxParty) => (await call<{ ok: boolean }>('/tin', { live: einvoiceState.value === 'live', tin: p.tin?.replace(/\s/g, ''), idType: p.idType ?? 'BRN', idNo: p.idNo?.replace(/\s/g, '') })).ok
