import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from '../../worker/index'
import { newJob } from './job'
import { applyLive, isFollowed, liveNumbers, readShipment, type Shipment } from './live'
import { todayRows } from './today'

const [klang, singapore, hamburg] = [{ code: 'MYPKG', name: 'Port Klang' }, { code: 'SGSIN', name: 'Singapore' }, { code: 'DEHAM', name: 'Hamburg' }]
const ship = (name: string) => ({ vessel: { name }, voyage: '01W' })
const sea = (arrives: string, more: object[] = []): Shipment => ({
  route: { port_of_loading: { location: klang, date_of_loading: '2030-01-01T10:00:00+08:00' }, port_of_discharge: { location: hamburg, date_of_discharge: '2030-02-03T10:00:00+01:00' } },
  containers: [{ number: 'TEST1234567', movements: [
    { event: 'ARRV', status: 'EST', location: hamburg, timestamp: arrives, ...ship('BIG SHIP') },
    { event: 'DEPA', status: 'ACT', location: klang, timestamp: '2030-01-02T23:30:00+08:00', ...ship('FEEDER') },
    { event: 'DISC', status: 'ACT', location: singapore, timestamp: '2030-01-04T08:00:00+08:00', ...ship('FEEDER') },
    ...more,
  ] }],
})
const about = { id: '7', mode: 'ocean' as const, number: 'TEST1234567' }

describe('what ShipsGo says', () => {
  it('reads a sea shipment in port time, and knows a port on the way from the last one', () => {
    expect(readShipment('ocean', sea('2030-02-01T01:00:00+01:00'))).toEqual({ vessel: 'FEEDER / 01W', etd: '2030-01-02', eta: '2030-02-01', departed: true, last: { text: 'Off the ship', place: 'Singapore', on: '2030-01-04' } })
    const s = readShipment('ocean', sea('2030-02-01T01:00:00+01:00', [{ event: 'DISC', status: 'ACT', location: hamburg, timestamp: '2030-02-02T09:00:00+01:00' }]))
    expect(s).toMatchObject({ arrived: true, discharged: '2030-02-02' })
  })
  it('reads a flight', () => {
    const [kul, fra] = [{ iata: 'KUL', name: 'Kuala Lumpur' }, { iata: 'FRA', name: 'Frankfurt' }]
    expect(readShipment('air', { route: { origin: { location: kul }, destination: { location: fra, date_of_rcf: '2030-01-04' } }, movements: [{ event: 'DEP', status: 'ACT', location: kul, flight: 'XX1', timestamp: '2030-01-02T23:00:00+08:00' }] })).toEqual({ vessel: 'XX1', etd: '2030-01-02', eta: '2030-01-04', departed: true, last: { text: 'Flight left', place: 'Kuala Lumpur', on: '2030-01-02' } })
  })
  it('copes with an empty reply', () => {
    expect(readShipment('ocean', {})).toEqual({})
    expect(readShipment('air', { route: null, movements: null })).toEqual({})
  })
})

describe('on the job', () => {
  it('moves the ETA, tells about it, and keeps a correction by hand until the carrier changes its mind', () => {
    const j = newJob('sea_import', 'SI-1')
    j.fields.etaPod = '2030-01-30'
    const say = (eta: string, today = '2030-01-05') => applyLive(j, about, { eta }, today)
    say('2030-02-01')
    say('2030-02-01', '2030-01-09')
    expect(j.fields.etaPod).toBe('2030-02-01')
    expect(j.live!.moved).toEqual({ from: '2030-01-30', to: '2030-02-01', on: '2030-01-05' })
    expect(todayRows([j], new Date(2030, 0, 6))[0]!.tasks.map((t) => t.text)).toContain('ETA moved from 30 Jan 2030 to 1 Feb 2030')
    j.fields.etaPod = '2030-02-05'
    say('2030-02-01')
    expect(j.fields.etaPod).toBe('2030-02-05')
    say('2030-02-08')
    expect(j.fields.etaPod).toBe('2030-02-08')
  })
  it('starts the free time when the containers come off, unless someone entered it', () => {
    const j = newJob('sea_import', 'SI-1')
    applyLive(j, about, { arrived: true, discharged: '2030-02-02' }, '2030-02-02')
    expect(j.dischargedOn).toBe('2030-02-02')
    expect(isFollowed(j)).toBe(false)
    applyLive(j, about, { arrived: true, discharged: '2030-02-03' }, '2030-02-03')
    expect(j.dischargedOn).toBe('2030-02-02')
  })
  it('knows by which numbers it can be followed', () => {
    const j = newJob('sea_export', 'SE-1')
    j.fields = { mblNo: 'test 001', bookingNo: 'TEST001' }
    j.containers = [{ no: 'TEST1234567' }, { no: 'TBA' }] as typeof j.containers
    expect(liveNumbers(j).map((n) => [n.kind, n.number])).toEqual([['booking', 'TEST001'], ['container', 'TEST1234567']])
    const a = newJob('air_import', 'AI-1')
    a.fields.mblNo = '123 4567 8901'
    expect(liveNumbers(a)[0]!.number).toBe('123-45678901')
    expect(liveNumbers(newJob('transport', 'T-1'))).toEqual([])
  })
})

describe('the part on Cloudflare', () => {
  afterEach(() => vi.unstubAllGlobals())
  const env = { ASSETS: { fetch: async () => new Response('the app') }, SUPABASE_URL: 'https://db.test', SUPABASE_KEY: 'public', SHIPSGO_TOKEN: 'top-secret' }
  const setup = (staff: unknown[], shipsgo = () => Response.json({ shipment: { id: 42 } })) => {
    const seen: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      seen.push({ url, init })
      return url.startsWith('https://db.test') ? Response.json(staff) : shipsgo()
    })
    return seen
  }
  const call = (path: string, body?: unknown, headers: Record<string, string> = { Authorization: 'Bearer me' }, e: Parameters<typeof worker.fetch>[1] = env) =>
    worker.fetch(new Request(`https://app.test${path}`, { headers, ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }) }), e)
  const box = { mode: 'ocean', kind: 'container', number: 'TEST1234567', reference: 'r-1' }

  it('lets only staff ask', async () => {
    const seen = setup([])
    expect((await call('/api/live', box)).status).toBe(401)
    expect((await call('/api/live', box, {})).status).toBe(401)
    expect(seen.every((s) => s.url.startsWith('https://db.test'))).toBe(true)
  })
  it('follows a shipment, also one that was already followed, and never shows the key', async () => {
    for (const status of [200, 409]) {
      const seen = setup([{ user_id: 'a' }], () => Response.json({ shipment: { id: 42 } }, { status }))
      const text = await (await call('/api/live', box)).text()
      expect(text).toBe('{"id":"42"}')
      expect(seen[1]).toMatchObject({ url: 'https://api.shipsgo.com/v2/ocean/shipments', init: { method: 'POST', body: '{"reference":"r-1","container_number":"TEST1234567"}', headers: { 'X-Shipsgo-User-Token': 'top-secret' } } })
      expect(JSON.stringify(seen[1])).not.toContain('Bearer')
    }
  })
  it('explains what is wrong', async () => {
    setup([{ user_id: 'a' }], () => new Response('no', { status: 402 }))
    expect(await (await call('/api/live', box)).json()).toEqual({ error: 'The ShipsGo account has no credits left.' })
    expect((await call('/api/live', { ...box, number: 'a?b=c' })).status).toBe(400)
    expect((await call('/api/live/ocean/7%2F..')).status).toBe(404)
    const off = { ...env, SHIPSGO_TOKEN: undefined }
    expect(await (await call('/api/live', undefined, undefined, off)).json()).toEqual({ on: false })
    expect((await call('/api/live', box, undefined, off)).status).toBe(503)
  })
  it('leaves the rest to the app', async () => {
    expect(await (await call('/jobs')).text()).toBe('the app')
  })
})
