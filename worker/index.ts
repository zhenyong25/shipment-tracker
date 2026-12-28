import { einvoice, type EinvoiceEnv } from './einvoice'
import { json, problem, TIMEOUT } from './reply'

/**
 * The small part of the app that runs on Cloudflare instead of in the browser. It asks ShipsGo where a shipment is, and sends
 * e-invoices to LHDN, because the keys for those must never reach a browser. Everything that isn't under /api/ is a file of the app.
 */
interface Env extends EinvoiceEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  SUPABASE_URL: string
  SUPABASE_KEY: string
  /** A secret. Added in the Cloudflare dashboard, never in this repository. */
  SHIPSGO_TOKEN?: string
}
const API = 'https://api.shipsgo.com/v2'

/** Only staff can read the staff list, so whoever can read a row of it is staff. */
async function isStaff(request: Request, env: Env): Promise<boolean> {
  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return false
  const reply = await fetch(`${env.SUPABASE_URL}/rest/v1/staff?select=user_id&limit=1`, { headers: { apikey: env.SUPABASE_KEY, Authorization: authorization }, signal: AbortSignal.timeout(TIMEOUT) })
  if (!reply.ok) return false
  const rows = await reply.json()
  return Array.isArray(rows) && rows.length > 0
}

const ask = (env: Env, path: string, body?: unknown) =>
  fetch(API + path, {
    ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }),
    headers: { 'X-Shipsgo-User-Token': env.SHIPSGO_TOKEN!, 'Content-Type': 'application/json', Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT),
  })

/** What went wrong, for the person who clicked. The reply of ShipsGo itself isn't passed on. */
function failed(status: number): Response {
  if (status === 402) return problem(402, 'The ShipsGo account has no credits left.')
  if (status === 401 || status === 403) return problem(502, 'ShipsGo refused the key. Check SHIPSGO_TOKEN in Cloudflare.')
  if (status === 404) return problem(404, 'ShipsGo no longer knows this shipment.')
  if (status === 429) return problem(429, 'ShipsGo is busy. Try again in a few minutes.')
  if (status === 400 || status === 422) return problem(422, 'ShipsGo did not accept this number.')
  return problem(502, `ShipsGo did not answer properly (${status}).`)
}

async function start(request: Request, env: Env): Promise<Response> {
  const input = (await request.json().catch(() => null)) as { mode?: string; kind?: string; number?: string; reference?: string } | null
  const number = String(input?.number ?? '').trim().toUpperCase()
  const reference = String(input?.reference ?? '')
  if (!/^[\w-]{1,80}$/.test(reference)) return problem(400, 'The reference is missing.')
  let body: Record<string, string>
  if (input?.mode === 'air') {
    if (!/^\d{3}-\d{8}$/.test(number)) return problem(400, 'An air waybill number has 11 digits.')
    body = { reference, awb_number: number }
  } else if (input?.mode === 'ocean' && (input.kind === 'container' || input.kind === 'booking')) {
    if (!/^[A-Z0-9/-]{4,40}$/.test(number)) return problem(400, 'This number has characters that a booking or container number never has.')
    body = { reference, [`${input.kind}_number`]: number }
  } else return problem(400, 'Unknown kind of shipment.')
  const reply = await ask(env, `/${input.mode}/shipments`, body)
  // 409 means it was already being followed. That gives the same number, and costs nothing.
  if (!reply.ok && reply.status !== 409) return failed(reply.status)
  const { shipment } = (await reply.json().catch(() => ({}))) as { shipment?: { id?: number } }
  return shipment?.id == null ? problem(502, 'ShipsGo did not say which shipment it follows.') : json({ id: String(shipment.id) })
}

async function look(env: Env, mode: string, id: string): Promise<Response> {
  const reply = await ask(env, `/${mode}/shipments/${id}`)
  if (!reply.ok) return failed(reply.status)
  const { shipment } = (await reply.json().catch(() => ({}))) as { shipment?: unknown }
  return shipment ? json({ shipment }) : problem(502, 'ShipsGo sent an empty reply.')
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    try {
      if (!(await isStaff(request, env))) return problem(401, 'Sign in again.')
      if (/^\/api\/einvoice(\/|$)/.test(pathname)) return await einvoice(request, env)
      if (pathname === '/api/live' && request.method === 'GET') return json({ on: !!env.SHIPSGO_TOKEN })
      const one = pathname.match(/^\/api\/live\/(ocean|air)\/(\d{1,20})$/)
      const known = one ? request.method === 'GET' : pathname === '/api/live' && request.method === 'POST'
      if (!known) return problem(404, 'There is nothing here.')
      if (!env.SHIPSGO_TOKEN) return problem(503, 'Live tracking is not switched on yet.')
      return one ? await look(env, one[1]!, one[2]!) : await start(request, env)
    } catch {
      return problem(502, 'The database or ShipsGo did not answer. Try again in a moment.')
    }
  },
}
