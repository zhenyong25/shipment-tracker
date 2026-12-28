import { describe, expect, it } from 'vitest'
import { CHARGES } from './charges'
import { matches, newJob } from './job'

const tax = (type: 'sea_export' | 'sea_import', id: string) => CHARGES[type].find((c) => c.id === id)?.tax

describe("RAF's sheets", () => {
  it('has the tax code of every sea charge that has one on the sheet', () => {
    expect(tax('sea_export', '1-SE-00001')).toBe('Z/S')
    expect(tax('sea_export', '2-SE-00009')).toBe('ZRE')
    expect(tax('sea_import', '2-SI-00009')).toBe('OS')
    expect(CHARGES.sea_export.filter((c) => !c.tax)).toEqual([])
    expect(CHARGES.sea_import.filter((c) => !c.tax).map((c) => c.code)).toEqual(['SI-00034']) // Profit share: "-" on the sheet
  })

  it('finds a job by its container seal, also when an older container has none', () => {
    const job = newJob('sea_import', 'SI-1')
    job.containers = [{ no: 'TEST1111111', delivery: '', advise: '', place: '' }, { no: 'TEST2222222', seal: 'SL998', delivery: '', advise: '', place: '' }]
    expect(matches(job, 'sl998')).toBe(true)
    expect(matches(job, 'sl999')).toBe(false)
  })
})
