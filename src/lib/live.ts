import type { Job } from './job'
import { isImport } from './jobTypes'
import { hasVoyage, isAir } from './voyage'

export type LiveMode = 'ocean' | 'air'
export interface LiveEvent { text: string; place?: string; on: string }
/** What the carrier last said about a shipment, kept with the job. */
export interface Live {
  /** Its number at ShipsGo. */
  id: string; mode: LiveMode
  /** The booking, container or air waybill number it is followed by. */
  number: string
  vessel?: string; etd?: string; eta?: string
  departed?: boolean; arrived?: boolean
  /** The last thing that really happened. */
  last?: LiveEvent
  /** The last time that the carrier moved the ETA. */
  moved?: { from: string; to: string; on: string }
}

// --- The parts of a ShipsGo reply that are used. Anything may be missing. ---
interface Place { code?: string | null; iata?: string | null; name?: string | null }
interface Movement { event?: string; status?: string; location?: Place | null; vessel?: { name?: string | null } | null; voyage?: string | null; flight?: string | null; timestamp?: string | null }
export interface Shipment {
  route?: {
    port_of_loading?: { location?: Place | null; date_of_loading?: string | null } | null
    port_of_discharge?: { location?: Place | null; date_of_discharge?: string | null; date_of_discharge_predicted?: string | null } | null
    origin?: { location?: Place | null; date_of_dep?: string | null } | null
    destination?: { location?: Place | null; date_of_rcf?: string | null } | null
  } | null
  containers?: { number?: string; movements?: Movement[] | null }[] | null
  movements?: Movement[] | null
}
const EVENTS: Record<string, string> = {
  EMSH: 'Empty container collected', GTIN: 'Container in at the port', LOAD: 'Loaded on the ship', DEPA: 'Ship left', ARRV: 'Ship arrived', DISC: 'Off the ship', GTOT: 'Container out of the port', EMRT: 'Empty container returned',
  RCS: 'Received by the airline', MAN: 'On the flight list', DEP: 'Flight left', ARR: 'Flight landed', RCF: 'Received at the airport', DLV: 'Delivered',
}

/** The day at the port itself, which is what the times are written in. */
const day = (s?: string | null) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : undefined)
const samePlace = (a?: Place | null, b?: Place | null) => !!a && !!b && ((!!a.code && a.code === b.code) || (!!a.iata && a.iata === b.iata) || (!!a.name && a.name === b.name))
const time = (m: Movement) => Date.parse(m.timestamp ?? '') || 0

export interface Snapshot extends Pick<Live, 'vessel' | 'etd' | 'eta' | 'departed' | 'arrived' | 'last'> { /** When the first container really came off at the port of discharge. */ discharged?: string }
export function readShipment(mode: LiveMode, s: Shipment): Snapshot {
  const moves = (mode === 'air' ? (s.movements ?? []) : (s.containers ?? []).flatMap((c) => c.movements ?? [])).filter((m) => m.event && day(m.timestamp)).sort((a, b) => time(a) - time(b))
  const actual = moves.filter((m) => m.status === 'ACT')
  const [start, end] = mode === 'air' ? [s.route?.origin, s.route?.destination] : [s.route?.port_of_loading, s.route?.port_of_discharge]
  const at = (events: string[], place?: Place | null) => moves.filter((m) => events.includes(m.event!) && samePlace(m.location, place))
  const leaves = at(mode === 'air' ? ['DEP'] : ['DEPA'], start?.location)[0]
  const arrives = at(mode === 'air' ? ['ARR', 'RCF'] : ['ARRV'], end?.location).at(-1)
  const off = at(['DISC'], end?.location).find((m) => m.status === 'ACT')
  const landed = arrives?.status === 'ACT' || !!off
  // The arrival itself comes first. Without it, the day the cargo comes off the ship is the nearest thing.
  const eta = day(arrives?.timestamp) ?? (mode === 'air' ? day(s.route?.destination?.date_of_rcf) : (landed ? undefined : day(s.route?.port_of_discharge?.date_of_discharge_predicted)) ?? day(s.route?.port_of_discharge?.date_of_discharge))
  const etd = day(leaves?.timestamp) ?? (mode === 'air' ? day(s.route?.origin?.date_of_dep) : day(s.route?.port_of_loading?.date_of_loading))
  const last = actual.at(-1)
  // The last ship that it is, or was, on. Before anything has moved, the first one planned.
  const carried = actual.filter((m) => m.vessel?.name || m.flight).at(-1) ?? moves.find((m) => m.vessel?.name || m.flight)
  const vessel = carried ? [carried.vessel?.name, carried.voyage].filter(Boolean).join(' / ') || carried.flight || undefined : undefined
  const place = last?.location?.name ?? undefined
  return {
    ...(vessel && { vessel }), ...(etd && { etd }), ...(eta && { eta }), ...(leaves?.status === 'ACT' && { departed: true }), ...(landed && { arrived: true }),
    ...(last && { last: { text: EVENTS[last.event!] ?? last.event!, ...(place && { place }), on: day(last.timestamp)! } }), ...(off && { discharged: day(off.timestamp) }),
  }
}

/**
 * Puts what the carrier says on the job. A date is only replaced when the carrier's own date is new,
 * so a date that someone corrected by hand stays until the carrier changes its mind.
 */
export function applyLive(j: Job, about: Pick<Live, 'id' | 'mode' | 'number'>, s: Snapshot, today: string) {
  const before = j.live?.id === about.id ? j.live : undefined
  const { discharged, ...said } = s
  const f = j.fields
  let moved = before?.moved
  if (s.eta && s.eta !== before?.eta) {
    const from = f.etaPod?.slice(0, 10)
    if (from !== s.eta) {
      if (from) moved = { from, to: s.eta, on: today }
      f.etaPod = s.eta
    }
  }
  if (s.etd && s.etd !== before?.etd && f.etdPol?.slice(0, 10) !== s.etd) f.etdPol = s.etd
  if (s.vessel && !f.vessel) f.vessel = s.vessel
  if (discharged && isImport(j.type) && !isAir(j)) j.dischargedOn ??= discharged
  // A reply that leaves something out doesn't take back what was known.
  j.live = { ...before, ...about, ...said, ...(moved && { moved }) }
}

export interface LiveNumber { mode: LiveMode; kind: 'container' | 'booking' | 'awb'; number: string; label: string }
/** The numbers of a job that it can be followed by, the best first. */
export function liveNumbers(j: Job): LiveNumber[] {
  if (!hasVoyage(j)) return []
  if (isAir(j)) {
    const digits = (j.fields.mblNo ?? '').replace(/\D/g, '')
    return digits.length === 11 ? [{ mode: 'air', kind: 'awb', number: `${digits.slice(0, 3)}-${digits.slice(3)}`, label: 'MAWB' }] : []
  }
  const clean = (s = '') => s.replace(/\s/g, '').toUpperCase()
  const list: LiveNumber[] = []
  const add = (kind: LiveNumber['kind'], label: string, value: string) => { if (/^[A-Z0-9/-]{4,40}$/.test(value) && !list.some((x) => x.number === value)) list.push({ mode: 'ocean', kind, number: value, label }) }
  add('booking', 'MBL', clean(j.fields.mblNo))
  add('booking', 'Booking', clean(j.fields.bookingNo))
  for (const c of j.containers) if (/^[A-Z]{4}\d{7}$/.test(clean(c.no))) add('container', 'Container', clean(c.no))
  return list
}
/** Still worth asking the carrier about. */
export const isFollowed = (j: Job) => !!j.live && !j.completed && !(j.live.arrived && (!isImport(j.type) || isAir(j) || j.dischargedOn))
