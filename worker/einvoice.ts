import { json, problem, TIMEOUT } from './reply'

/**
 * Passes e-invoices on to MyInvois, the system of the tax office LHDN. The client secret of the company must never reach a browser.
 * Everything goes to the test system until MYINVOIS_MODE is "live".
 */
export interface EinvoiceEnv { MYINVOIS_CLIENT_ID?: string; MYINVOIS_CLIENT_SECRET?: string; MYINVOIS_MODE?: string }
const isLive = (env: EinvoiceEnv) => env.MYINVOIS_MODE?.trim().toLowerCase() === 'live'
const base = (env: EinvoiceEnv) => `https://${isLive(env) ? '' : 'preprod-'}api.myinvois.hasil.gov.my`

/** LHDN allows few sign-ins a minute, so one is used until it runs out. */
let signedIn: { key: string; token: string; until: number } | undefined
class SignInFailed extends Error {}
async function token(env: EinvoiceEnv): Promise<string> {
  const key = base(env) + env.MYINVOIS_CLIENT_ID + env.MYINVOIS_CLIENT_SECRET
  if (signedIn?.key === key && signedIn.until > Date.now()) return signedIn.token
  const reply = await fetch(`${base(env)}/connect/token`, {
    method: 'POST', signal: AbortSignal.timeout(TIMEOUT),
    body: new URLSearchParams({ client_id: env.MYINVOIS_CLIENT_ID!, client_secret: env.MYINVOIS_CLIENT_SECRET!, grant_type: 'client_credentials', scope: 'InvoicingAPI' }),
  })
  const said = (await reply.json().catch(() => ({}))) as { access_token?: string; expires_in?: number }
  if (!reply.ok || !said.access_token) throw new SignInFailed()
  signedIn = { key, token: said.access_token, until: Date.now() + ((said.expires_in ?? 3600) - 120) * 1000 }
  return signedIn.token
}
async function ask(env: EinvoiceEnv, path: string, method = 'GET', body?: unknown): Promise<Response> {
  const once = async () => fetch(`${base(env)}/api/v1.0${path}`, {
    method, signal: AbortSignal.timeout(TIMEOUT), ...(body !== undefined && { body: JSON.stringify(body) }),
    headers: { Authorization: `Bearer ${await token(env)}`, 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Language': 'en' },
  })
  const reply = await once()
  if (reply.status !== 401) return reply
  signedIn = undefined
  return once()
}

interface Fault { error?: unknown; message?: string; propertyPath?: string | null; innerError?: Fault[] | null; details?: Fault[] | null }
/** Every message in LHDN's nested errors, the most precise ones only. */
function messages(fault: Fault | null | undefined): string[] {
  if (!fault) return []
  if (fault.error && typeof fault.error === 'object') return messages(fault.error as Fault)
  const inner = [...(fault.innerError ?? []), ...(fault.details ?? [])].flatMap(messages)
  if (inner.length) return [...new Set(inner)].slice(0, 20)
  const text = typeof fault.error === 'string' ? fault.error : fault.message
  return text ? [`${text}${fault.propertyPath ? ` (${fault.propertyPath})` : ''}`.slice(0, 400)] : []
}
async function failed(reply: Response): Promise<Response> {
  const { status } = reply
  const said = messages((await reply.json().catch(() => null)) as Fault | null)
  // Only these say for sure that nothing was accepted.
  const refused = [400, 401, 403, 404, 413, 429].includes(status)
  if (status === 401 || status === 403) return problem(502, `LHDN refused the request. Check that the client ID and secret belong to the company with this TIN. ${said.join(' ')}`.trim(), { refused })
  if (status === 429) return problem(429, 'LHDN is busy. Try again in a minute.', { refused })
  return problem(refused || status === 422 ? 422 : 502, said.join(' ') || `LHDN did not answer properly (${status}).`, { refused })
}

interface Summary { uuid?: string; submissionUid?: string; submissionUID?: string; longId?: string; internalId?: string; status?: string; dateTimeValidated?: string; dateTimeReceived?: string; documentStatusReason?: string }
const STATUSES = ['Submitted', 'Valid', 'Invalid', 'Cancelled']
async function told(env: EinvoiceEnv, d: Summary, submission?: string) {
  const status = STATUSES.find((s) => s.toLowerCase() === d.status?.toLowerCase()) ?? 'Submitted'
  let errors: string[] = []
  if (status === 'Invalid' && d.uuid) {
    const reply = await ask(env, `/documents/${encodeURIComponent(d.uuid)}/details`)
    const said = (await reply.json().catch(() => ({}))) as { validationResults?: { validationSteps?: { status?: string; error?: Fault }[] } }
    errors = (said.validationResults?.validationSteps ?? []).filter((s) => s.status?.toLowerCase() === 'invalid').flatMap((s) => messages(s.error))
    if (!errors.length) errors = ['LHDN did not say why. Look it up in the MyInvois portal.']
  }
  return { status, uuid: d.uuid, submission: submission ?? d.submissionUid ?? d.submissionUID, longId: d.longId || undefined, validatedAt: status === 'Valid' || status === 'Cancelled' ? d.dateTimeValidated : undefined, reason: d.documentStatusReason || undefined, errors }
}

const base64 = (bytes: Uint8Array) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s) }
async function send(env: EinvoiceEnv, input: Record<string, unknown>): Promise<Response> {
  const no = String(input.no ?? '')
  const text = JSON.stringify(input.document ?? null)
  if (!no || no.length > 50 || !text.startsWith('{"_D"')) return problem(400, 'The invoice is incomplete.', { refused: true })
  const bytes = new TextEncoder().encode(text)
  if (bytes.length > 300_000) return problem(413, 'The invoice is too long for LHDN.', { refused: true })
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const reply = await ask(env, '/documentsubmissions/', 'POST', { documents: [{ format: 'JSON', document: base64(bytes), documentHash: hash, codeNumber: no }] })
  if (!reply.ok) return failed(reply)
  const said = (await reply.json()) as { submissionUID?: string; submissionUid?: string; acceptedDocuments?: { uuid?: string }[]; rejectedDocuments?: { error?: Fault }[] }
  const refused = said.rejectedDocuments?.[0]
  if (refused) return problem(422, messages(refused.error).join(' ') || 'LHDN refused the invoice.', { refused: true })
  const uuid = said.acceptedDocuments?.[0]?.uuid
  const submission = said.submissionUid ?? said.submissionUID
  return uuid && submission ? json({ uuid, submission }) : problem(502, 'LHDN did not say whether it accepted the invoice.')
}
async function look(env: EinvoiceEnv, submission: string): Promise<Response> {
  const reply = await ask(env, `/documentsubmissions/${submission}?pageNo=1&pageSize=10`)
  if (!reply.ok) return failed(reply)
  const { documentSummary } = (await reply.json()) as { documentSummary?: Summary[] }
  return json(documentSummary?.[0] ? await told(env, documentSummary[0], submission) : { status: 'Submitted', errors: [] })
}
/** For when the answer to a submission got lost: has an invoice with this number arrived since? */
async function find(env: EinvoiceEnv, no: string, since: string): Promise<Response> {
  const from = new Date(since)
  if (!no || isNaN(+from)) return problem(400, 'The invoice number is missing.')
  const at = (ms: number) => new Date(ms).toISOString().slice(0, 19) + 'Z'
  for (let page = 1; page <= 10; page++) {
    const query = new URLSearchParams({ pageNo: String(page), pageSize: '100', InvoiceDirection: 'Sent', submissionDateFrom: at(+from - 120_000), submissionDateTo: at(+from + 900_000) })
    const reply = await ask(env, `/documents/recent?${query}`)
    if (!reply.ok) return failed(reply)
    const { result = [], metadata } = (await reply.json()) as { result?: Summary[]; metadata?: { totalPages?: number } }
    const own = result.filter((d) => d.internalId === no)
    const one = own.find((d) => d.status !== 'Invalid') ?? own[0]
    if (one) return json({ found: await told(env, one) })
    if (page >= (metadata?.totalPages ?? 1)) return json({ found: null })
  }
  return problem(502, 'LHDN has too many invoices from that moment. Look it up in the MyInvois portal.')
}
async function cancel(env: EinvoiceEnv, input: Record<string, unknown>): Promise<Response> {
  const [uuid, reason] = [String(input.uuid ?? ''), String(input.reason ?? '').trim()]
  if (!/^[A-Z0-9]{10,40}$/i.test(uuid) || !reason || reason.length > 300) return problem(400, 'Enter a reason of at most 300 characters.')
  const reply = await ask(env, `/documents/state/${uuid}/state`, 'PUT', { status: 'cancelled', reason })
  return reply.ok ? json({ ok: true }) : failed(reply)
}
async function checkTin(env: EinvoiceEnv, input: Record<string, unknown>): Promise<Response> {
  const [tin, type, no] = [input.tin, input.idType, input.idNo].map((x) => String(x ?? '').trim())
  if (!tin || !no || !['BRN', 'NRIC', 'PASSPORT', 'ARMY'].includes(type!)) return problem(400, 'Enter the TIN and the registration number first.')
  const reply = await ask(env, `/taxpayer/validate/${encodeURIComponent(tin)}?${new URLSearchParams({ idType: type!, idValue: no })}`)
  if (reply.ok) return json({ ok: true })
  return reply.status === 404 || reply.status === 400 ? json({ ok: false }) : failed(reply)
}

/** Answers everything under /api/einvoice. The caller has checked that it is staff who asks. */
export async function einvoice(request: Request, env: EinvoiceEnv): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname.slice('/api/einvoice'.length)
  const what = `${request.method} ${path}`
  const live = isLive(env)
  const on = !!(env.MYINVOIS_CLIENT_ID && env.MYINVOIS_CLIENT_SECRET)
  if (what === 'GET ') return json({ on, live })
  if (!on) return problem(503, 'E-invoicing is not switched on yet.', { refused: true })
  try {
    // The person saw "test" or "real" on the screen. It must not be the other one by now.
    const input = request.method === 'POST' ? (((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>) : { live: url.searchParams.get('live') === 'true' }
    if (input.live !== live) return problem(409, `The app now uses the ${live ? 'real' : 'test'} system of LHDN. Reload the page.`, { refused: true })
    if (what === 'POST ') return await send(env, input)
    if (what === 'POST /cancel') return await cancel(env, input)
    if (what === 'POST /tin') return await checkTin(env, input)
    if (what === 'GET /find') return await find(env, url.searchParams.get('no') ?? '', url.searchParams.get('since') ?? '')
    const one = what.match(/^GET \/submission\/([A-Z0-9]{10,40})$/i)
    return one ? await look(env, one[1]!) : problem(404, 'There is nothing here.', { refused: true })
  } catch (e) {
    if (e instanceof SignInFailed) return problem(502, `LHDN refused the client ID or secret. Check them in Cloudflare. They must be the ones of the ${live ? 'real' : 'test'} system.`, { refused: true })
    return problem(502, 'LHDN did not answer. Try again in a moment.')
  }
}
