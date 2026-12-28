import { ref } from 'vue'
import { isShared } from '../config'
import { useJobStore } from '../stores/jobs'
import { toDateString, type Job } from './job'
import { applyLive, isFollowed, readShipment, type Live, type LiveNumber, type Shipment } from './live'
import { supabase } from './supabase'

/** unknown: not asked yet. off: there is no ShipsGo key yet. */
export const liveState = ref<'unknown' | 'on' | 'off'>('unknown')
const EVERY = 6 * 3_600_000
const KEY = 'shipment-tracker:live-checked:v1'

async function call<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await supabase().auth.getSession()
  const reply = await fetch(`/api/live${path}`, {
    ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }),
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json' },
  })
  // Without the part that runs on Cloudflare, such as on your own machine, this address gives the app's own page.
  if (!reply.headers.get('Content-Type')?.includes('json')) throw new Error('Live tracking only works on the published app.')
  const answer = (await reply.json()) as T & { error?: string }
  if (!reply.ok) throw new Error(answer.error ?? 'The carrier could not be asked.')
  return answer
}
export async function checkLiveState() {
  if (!isShared || liveState.value === 'on') return
  liveState.value = await call<{ on: boolean }>('').then((a) => (a.on ? 'on' : 'off'), () => 'off')
}

const checkedAt = (): Record<string, number> => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { return {} }
}
export const lastChecked = (job: Job) => checkedAt()[job.id]
function remember(id: string) {
  const known = Object.fromEntries(Object.entries(checkedAt()).filter(([, at]) => Date.now() - at < 30 * 86_400_000))
  try { localStorage.setItem(KEY, JSON.stringify({ ...known, [id]: Date.now() })) } catch { /* Then it is only asked more often. */ }
}

/** Asks where a shipment is, and saves the job only when something is new. */
async function look(jobId: string, about: Pick<Live, 'id' | 'mode' | 'number'>) {
  const store = useJobStore()
  const { shipment } = await call<{ shipment: Shipment }>(`/${about.mode}/${about.id}`)
  remember(jobId)
  const said = readShipment(about.mode, shipment)
  const today = toDateString(new Date())
  const change = (j: Job) => applyLive(j, about, said, today)
  const now = store.byId(jobId)
  if (!now) return
  const next = JSON.parse(JSON.stringify(now)) as Job
  change(next)
  if (JSON.stringify(sorted(next)) !== JSON.stringify(sorted(now))) await store.update(jobId, change)
}
/** Keys in a fixed order: the database gives them back in its own. */
const sorted = (x: unknown): unknown => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : x)

export async function follow(job: Job, n: LiveNumber) {
  // Our own number for it. It says nothing about the job or the customer.
  const { id } = await call<{ id: string }>('', { mode: n.mode, kind: n.kind, number: n.number, reference: `${job.id.slice(0, 8)}-${n.number.replace(/[^\w-]/g, '-')}` })
  const about = { id, mode: n.mode, number: n.number }
  // Kept first: following costs a credit, so it must not get lost when the next question fails.
  await useJobStore().update(job.id, (j) => { if (j.live?.id !== id) j.live = about })
  await look(job.id, about)
}
export const lookAgain = (job: Job) => look(job.id, { id: job.live!.id, mode: job.live!.mode, number: job.live!.number })

let busy = false
/** Asks about every followed job that wasn't asked about lately, one by one. */
export async function lookAtAll() {
  if (busy || !isShared) return
  const store = useJobStore()
  const due = () => store.jobs.filter((j) => isFollowed(j) && Date.now() - (lastChecked(j) ?? 0) > EVERY)
  if (!due().length) return
  busy = true
  try {
    await checkLiveState()
    if (liveState.value !== 'on') return
    for (const { id } of due()) {
      const job = store.byId(id)
      // One that fails waits for its next turn, and doesn't hold up the others.
      if (job?.live) await lookAgain(job).catch(() => remember(id))
      await new Promise((r) => setTimeout(r, 1000))
    }
  } finally {
    busy = false
  }
}
