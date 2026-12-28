import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from '../../worker/index'
import type { Company } from './company'
import type { Bill, Customer } from './customers'
import { buildInvoice, isLocked, maySend, missing, publicLink, type EInvoice } from './einvoice'
import { newJob } from './job'
import { todayRows } from './today'

const tax = { tin: 'c 1234567890', idNo: '202001234567', line1: '1 Test Road', postcode: '50480', city: 'Klang', state: '10', phone: '+60 3-1234 5678' }
const us: Company = { name: 'Us Sdn Bhd', details: '', payment: '', sstNo: 'W10-0000-00000000', tax }
const them: Customer = { id: 'c', name: 'Example Sdn Bhd', tax: { ...tax, tin: 'C2222222220' } }
const bill: Bill = { no: 'INV-1', date: '2030-01-01', amount: 1106.05, draft: { kind: 'invoice', number: 'INV-1', date: '2030-01-01', to: 'EXAMPLE SDN. BHD.\nSomewhere', rows: [], containers: [], notes: '', lines: [{ text: 'Ocean Freight', amount: 1000, rate: 0 }, { text: 'Forwarding', amount: 90.05, rate: 6 }, { text: 'Seal', amount: 10.1, rate: 6 }] } }

describe('the invoice for LHDN', () => {
  const doc = buildInvoice(bill, us, them, new Date('2030-01-02T17:30:45.123Z')).Invoice[0]!
  it('adds up', () => {
    const lines = doc.InvoiceLine
    const net = lines.reduce((a, l) => a + (l.LineExtensionAmount[0]!._ as number), 0)
    const taxes = lines.reduce((a, l) => a + (l.TaxTotal[0]!.TaxAmount[0]!._ as number), 0)
    const totals = doc.LegalMonetaryTotal[0]!
    expect(totals.TaxExclusiveAmount[0]!._).toBeCloseTo(net, 5)
    expect(doc.TaxTotal[0]!.TaxAmount[0]!._).toBeCloseTo(taxes, 5)
    expect(totals.PayableAmount[0]!._).toBeCloseTo(net + taxes, 5)
    expect(doc.TaxTotal[0]!.TaxSubtotal.map((t) => [t.TaxCategory[0]!.ID[0]!._, t.TaxableAmount[0]!._, t.TaxAmount[0]!._])).toEqual([['02', 100.15, 6.01], ['06', 1000, 0]])
  })
  it('says who, when and what in the way LHDN wants', () => {
    expect([doc.IssueDate[0]!._, doc.IssueTime[0]!._]).toEqual(['2030-01-02', '17:30:45Z'])
    expect(doc.InvoiceTypeCode).toEqual([{ _: '01', listVersionID: '1.0' }])
    const seller = doc.AccountingSupplierParty[0]!.Party[0]!
    expect(seller.PartyIdentification.map((p) => [p.ID[0]!._, (p.ID[0] as unknown as { schemeID: string }).schemeID])).toEqual([['C1234567890', 'TIN'], ['202001234567', 'BRN'], ['W10-0000-00000000', 'SST'], ['NA', 'TTX']])
    expect(seller.Contact).toEqual([{ Telephone: [{ _: '+60312345678' }] }])
    expect(doc.AccountingCustomerParty[0]!.Party[0]!.PartyIdentification[2]!.ID[0]!._).toBe('NA')
  })
  it('uses the state code for abroad', () => {
    const abroad = buildInvoice(bill, us, { ...them, tax: { ...them.tax, country: 'SGP', state: undefined } }, new Date()).Invoice[0]!
    expect(abroad.AccountingCustomerParty[0]!.Party[0]!.PostalAddress[0]!.CountrySubentityCode[0]!._).toBe('17')
  })
  it('knows what is missing', () => {
    expect(missing(bill, us, them)).toEqual({ company: [], customer: [], invoice: [] })
    expect(missing(bill, { ...us, tax: undefined }, undefined).company).toHaveLength(6)
    expect(missing(bill, us, { ...them, tax: { ...them.tax, tin: '123', postcode: '504' } }).customer).toEqual(['a proper TIN, such as C1234567890', 'a postcode of 5 digits'])
    expect(missing(bill, us, { ...them, name: 'Other Bhd' }).invoice[0]).toContain('Other Bhd')
    expect(missing(bill, { ...us, sstNo: '' }, them).invoice[0]).toContain('SST')
    expect(missing({ ...bill, draft: undefined }, us, them).invoice[0]).toContain('save it again')
  })
})

describe('sending it only once', () => {
  const job = (e?: Partial<EInvoice>) => { const j = newJob('transport', 'T-1'); j.bill = bill; if (e) j.einvoice = { live: true, no: 'INV-1', amount: 1106.05, status: 'Valid', sentAt: '2030-01-02T00:00:00Z', ...e }; return j }
  it('never while LHDN may have it', () => {
    expect(maySend(job(), true)).toBe(true)
    for (const status of ['Sending', 'Submitted', 'Valid'] as const) expect([maySend(job({ status }), true), maySend(job({ status }), false), isLocked(job({ status }))]).toEqual([false, false, true])
    for (const status of ['Invalid', 'Cancelled'] as const) expect([maySend(job({ status }), true), isLocked(job({ status }))]).toEqual([true, false])
  })
  it('lets a test be followed by the real one', () => {
    expect([maySend(job({ live: false }), false), maySend(job({ live: false }), true), isLocked(job({ live: false }))]).toEqual([false, true, false])
  })
  it('shows a refused one on the Today page', () => {
    expect(todayRows([job({ status: 'Invalid' })], new Date(2030, 0, 2))[0]!.tasks.map((t) => t.text)).toContain('LHDN refused e-invoice INV-1')
    expect(JSON.stringify(todayRows([job({ status: 'Invalid', live: false })], new Date(2030, 0, 2)))).not.toContain('LHDN')
  })
  it('links to LHDN only when it is valid', () => {
    expect(publicLink(job({ uuid: 'U', longId: 'L' }).einvoice)).toBe('https://myinvois.hasil.gov.my/U/share/L')
    expect(publicLink(job({ uuid: 'U', longId: 'L', live: false }).einvoice)).toBe('https://preprod.myinvois.hasil.gov.my/U/share/L')
    expect(publicLink(job({ uuid: 'U', longId: 'L', status: 'Cancelled' }).einvoice)).toBe('')
  })
})

describe('the part on Cloudflare', () => {
  afterEach(() => vi.unstubAllGlobals())
  let n = 0
  /** Each test has its own key, because a sign-in is remembered. */
  const env = (more = {}) => ({ ASSETS: { fetch: async () => new Response('') }, SUPABASE_URL: 'https://db.test', SUPABASE_KEY: 'public', MYINVOIS_CLIENT_ID: `id${++n}`, MYINVOIS_CLIENT_SECRET: 'top-secret', ...more })
  const setup = (lhdn: (path: string) => Response, staff: unknown[] = [{ user_id: 'x' }]) => {
    const seen: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      seen.push({ url, init })
      if (url.startsWith('https://db.test')) return Response.json(staff)
      return url.endsWith('/connect/token') ? Response.json({ access_token: 'tok', expires_in: 3600 }) : lhdn(new URL(url).pathname)
    })
    return seen
  }
  const call = async (e: ReturnType<typeof env>, path: string, body?: object) => {
    const reply = await worker.fetch(new Request(`https://app.test/api/einvoice${path}`, { headers: { Authorization: 'Bearer me' }, ...(body && { method: 'POST', body: JSON.stringify(body) }) }), e)
    return { status: reply.status, body: await reply.json() }
  }
  const invoice = { live: false, no: 'INV-1', document: buildInvoice(bill, us, them, new Date()) }

  it('lets only staff ask', async () => {
    const seen = setup(() => Response.json({}), [])
    expect((await call(env(), '', invoice)).status).toBe(401)
    expect(seen.every((s) => s.url.startsWith('https://db.test'))).toBe(true)
  })
  it('uses the test system unless told otherwise, and keeps the keys to itself', async () => {
    setup(() => Response.json({}))
    expect((await call(env(), '')).body).toEqual({ on: true, live: false })
    expect((await call(env({ MYINVOIS_MODE: 'live' }), '')).body).toEqual({ on: true, live: true })
    expect((await call(env({ MYINVOIS_CLIENT_SECRET: undefined }), '')).body).toEqual({ on: false, live: false })
  })
  it('sends the invoice with its fingerprint, and signs in once', async () => {
    const seen = setup(() => Response.json({ submissionUid: 'SUB', acceptedDocuments: [{ uuid: 'UUID' }] }, { status: 202 }))
    const e = env()
    expect((await call(e, '', invoice)).body).toEqual({ uuid: 'UUID', submission: 'SUB' })
    await call(e, '', invoice)
    const lhdn = seen.filter((s) => !s.url.startsWith('https://db.test'))
    expect(lhdn.map((s) => s.url)).toEqual(['https://preprod-api.myinvois.hasil.gov.my/connect/token', ...Array(2).fill('https://preprod-api.myinvois.hasil.gov.my/api/v1.0/documentsubmissions/')])
    const [d] = JSON.parse(String(lhdn[1]!.init.body)).documents
    const bytes = Uint8Array.from(atob(d.document), (c) => c.charCodeAt(0))
    expect(JSON.parse(new TextDecoder().decode(bytes))).toEqual(JSON.parse(JSON.stringify(invoice.document)))
    expect(d.documentHash).toBe([...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join(''))
  })
  it('never sends a real one when the screen said test', async () => {
    const seen = setup(() => Response.json({}))
    const said = await call(env({ MYINVOIS_MODE: 'live' }), '', invoice)
    expect([said.status, seen.some((s) => s.url.includes('hasil'))]).toEqual([409, false])
  })
  it('tells a refusal from a lost answer', async () => {
    setup(() => Response.json({ submissionUid: 'S', acceptedDocuments: [], rejectedDocuments: [{ error: { message: 'Validation Error', details: [{ message: 'Bad city', propertyPath: 'Invoice.City' }] } }] }, { status: 202 }))
    expect((await call(env(), '', invoice)).body).toEqual({ error: 'Bad city (Invoice.City)', refused: true })
    setup(() => new Response('oops', { status: 503 }))
    expect((await call(env(), '', invoice)).body).toMatchObject({ refused: false })
    setup(() => { throw new Error('timeout') })
    expect((await call(env(), '', invoice)).body).not.toHaveProperty('refused')
  })
  it('says why an invoice is invalid', async () => {
    setup((path) => Response.json(path.endsWith('/details')
      ? { validationResults: { validationSteps: [{ status: 'Valid' }, { status: 'Invalid', error: { error: 'Step', innerError: [{ error: 'Unknown TIN', propertyPath: null }] } }] } }
      : { documentSummary: [{ uuid: 'UUID', status: 'Invalid', longId: '' }] }))
    expect((await call(env(), '/submission/ABCDEFGHIJ1234?live=false')).body).toMatchObject({ status: 'Invalid', uuid: 'UUID', errors: ['Unknown TIN'] })
  })
  it('finds an invoice whose answer got lost', async () => {
    setup(() => Response.json({ result: [{ internalId: 'INV-2' }, { internalId: 'INV-1', uuid: 'U', submissionUID: 'S', status: 'Valid', longId: 'L' }], metadata: { totalPages: 1 } }))
    expect((await call(env(), '/find?live=false&no=INV-1&since=2030-01-01T00:00:00Z')).body).toMatchObject({ found: { status: 'Valid', submission: 'S' } })
    expect((await call(env(), '/find?live=false&no=INV-9&since=2030-01-01T00:00:00Z')).body).toEqual({ found: null })
  })
  it('does not repeat the secret, and refuses odd ids', async () => {
    vi.stubGlobal('fetch', async (url: string) => (url.startsWith('https://db.test') ? Response.json([{}]) : Response.json({ error: 'invalid_client top-secret' }, { status: 400 })))
    const said = await call(env(), '', invoice)
    expect(said.body).toMatchObject({ refused: true })
    expect(JSON.stringify(said.body)).not.toContain('top-secret')
    expect((await call(env(), '/submission/..%2F..%2Fx?live=false')).status).toBe(404)
  })
})
