import { describe, expect, it } from 'vitest'
import { newJob } from './job'
import type { JobType } from './jobTypes'
import { shipLook, shipSize } from './ships'

const job = (fields: Record<string, string>, type: JobType = 'sea_import') => ({ ...newJob(type, 'X'), fields })

describe('ships on the globe', () => {
  it('sizes a ship by its sailing time', () => {
    expect(shipSize(job({ etdPol: '2026-12-01', etaPod: '2026-12-05' }))).toBe('feeder')
    expect(shipSize(job({ etdPol: '2026-12-01', etaPod: '2026-12-11' }))).toBe('standard')
    expect(shipSize(job({ etdPol: '2026-12-01', etaPod: '2027-01-05' }))).toBe('large')
    expect(shipSize(job({ etdPol: '2026-12-01' }))).toBe('standard')
    expect(shipSize(job({ etdPol: '2026-12-05', etaPod: '2026-12-01' }))).toBe('standard')
    expect(shipSize(job({}, 'sea_export_local'))).toBe('feeder')
  })

  it('colours a ship by its line, and keeps one colour per vessel', () => {
    expect(shipLook(job({ vessel: 'CMA CGM TEST / 1E' }))!.hull).toBe(shipLook(job({ carrier: 'CMA CGM Test Line' }))!.hull)
    expect(shipLook(job({ vessel: 'TEST STAR / 01E' }))!.hull).toBe(shipLook(job({ vessel: 'Test Star / 99W' }))!.hull)
    const hulls = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE'].map((vessel) => shipLook(job({ vessel }))!.hull)
    expect(new Set(hulls).size).toBeGreaterThan(2)
  })

  it('leaves planes alone', () => expect(shipLook(job({}, 'air_export'))).toBeUndefined())
})
