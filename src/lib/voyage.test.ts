import { describe, expect, it } from 'vitest'
import { newJob } from './job'
import { allPlaces, findPlace } from './ports'
import { distanceKm, seaRoute, type Point } from './seaRoute'
import { FEATURED, TOUR } from './tour'
import { voyage } from './voyage'

const now = new Date(2030, 0, 11, 12)
const trip = (etdPol = '', etaPod = '') => {
  const job = newJob('sea_import', 'J')
  job.fields = { etdPol, etaPod }
  return voyage(job, now)
}

describe('where a shipment is', () => {
  it('estimates the position from the ETD and ETA', () => {
    expect(trip('2030-01-01', '2030-01-22')).toMatchObject({ state: 'moving', fraction: 0.5, text: '11 days to ETA' })
    expect(trip('2030-01-11', '2030-01-12')).toMatchObject({ state: 'moving', text: '1 day to ETA' })
  })
  it('stays at the port before the ETD', () => {
    expect(trip('2030-01-13', '2030-01-20')).toEqual({ state: 'waiting', fraction: 0, text: 'Leaves in 2 days' })
  })
  it('never claims that a shipment has arrived, only that the ETA has passed', () => {
    expect(trip('2030-01-01', '2030-01-11')).toMatchObject({ state: 'due', fraction: 1, text: 'ETA is today' })
    expect(trip('', '2030-01-10')).toMatchObject({ state: 'due', fraction: 1, text: 'ETA was 1 day ago' })
  })
  it("says what is missing instead of guessing", () => {
    expect(trip()).toMatchObject({ state: 'unknown', fraction: 0, text: 'No ETD or ETA yet' })
    expect(trip('2030-01-01')).toMatchObject({ state: 'unknown', text: 'No ETA yet' })
    expect(trip('2030-01-09', '2030-01-02')).toMatchObject({ state: 'unknown', text: 'The ETA is before the ETD' })
  })
})

describe('ports', () => {
  it.each([
    ['PORT KLANG (WESTPORT TERMINAL)', 'Port Klang'], ['PORT KELANG', 'Port Klang'], ['TIANJIN XINGANG', 'Tianjin'], ['Hamburg, Germany', 'Hamburg'],
    ['CNTAO', 'Qingdao'], ['Ho Chi Minh (Cat Lai)', 'Ho Chi Minh City'], ['NEW YORK, NY', 'New York'],
  ])('knows %s', (text, name) => expect(findPlace(text, false)?.name).toBe(name))
  it('uses airports for air jobs', () => {
    expect(findPlace('KUL', true)?.name).toBe('Kuala Lumpur')
    expect(findPlace('Kuala Lumpur (KUL)', true)?.name).toBe('Kuala Lumpur')
    expect(findPlace('Penang', true)).not.toEqual(findPlace('Penang', false))
  })
  it("doesn't guess", () => {
    for (const text of ['', undefined, 'Atlantis', 'TO BE ADVISED', 'WE CAN SIN']) expect(findPlace(text, false)).toBeUndefined()
    expect(findPlace('WE CAN SIN', true)).toBeUndefined()
  })
  it('has a real position for every place', () => {
    for (const p of allPlaces()) expect(Math.abs(p.lat) < 90 && Math.abs(p.lon) <= 180 && !!p.lat && !!p.lon, p.name).toBe(true)
  })
})

describe('sea routes', () => {
  const route = (from: string, to: string) => {
    const at = (name: string): Point => { const p = findPlace(name, false)!; return [p.lon, p.lat] }
    const points = seaRoute(at(from), at(to))
    return { points, miles: points.slice(1).reduce((n, p, i) => n + distanceKm(points[i]!, p), 0) / 1.852 }
  }
  it('goes around land, at a realistic distance', () => {
    const { points, miles } = route('Tianjin', 'Port Klang')
    expect(miles).toBeGreaterThan(2800)
    expect(miles).toBeLessThan(3300)
    expect(points.some(([lon, lat]) => lon > 103 && lon < 105 && lat < 2)).toBe(true) // Past Singapore.
  })
  it('takes the Suez Canal to Europe, and crosses the date line to America', () => {
    expect(route('Port Klang', 'Hamburg').points.some(([lon, lat]) => lon > 31 && lon < 34 && lat > 28 && lat < 32)).toBe(true)
    expect(route('Port Klang', 'Los Angeles').miles).toBeLessThan(8600)
  })
})

it('knows every port on the sign-in page', () => {
  expect(TOUR).toHaveLength(11)
  for (const id of FEATURED) expect(TOUR.some((v) => v.id === id), id).toBe(true)
})
