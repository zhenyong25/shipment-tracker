import { describe, expect, it } from 'vitest'
import { CHARGES } from './charges'
import { invoiceLinesFor, matches, newJob, totals } from './job'

const tax = (type: 'sea_export' | 'sea_import', id: string) => CHARGES[type].find((c) => c.id === id)?.tax

describe("RAF's sheets", () => {
  it('has the tax code of every sea charge that has one on the sheet', () => {
    expect(tax('sea_export', '1-SE-00001')).toBe('Z/S')
    expect(tax('sea_export', '2-SE-00009')).toBe('ZRE')
    expect(tax('sea_import', '2-SI-00009')).toBe('OS')
    expect(CHARGES.sea_export.filter((c) => !c.tax)).toEqual([])
    expect(CHARGES.sea_import.filter((c) => !c.tax).map((c) => c.code)).toEqual(['SI-00034']) // Profit share: "-" on the sheet
  })

  it('shows an AFR surcharge saved under Other Charges as a shipping charge, with the same totals', () => {
    const job = newJob('sea_export', 'SE-1')
    const line = (name: string, myr: number) => ({ name, currency: 'MYR', rate: 1, foreign: null, myr, chargeId: '2-SE-00020' })
    job.charges = { '2-SE-00020': { planned: 100, amount: 200 } }
    job.invoices = [{ invoiceNo: 'T1', date: '2026-12-01', fileName: '', lines: [line('AFR SURCHARGE(AFS)', 120)] }]
    expect(invoiceLinesFor(job, '1-SE-00020').map((l) => l.myr)).toEqual([120])
    expect(invoiceLinesFor(job, '2-SE-00020')).toEqual([])
    expect(totals(job)).toMatchObject({ cost: 120, estimated: 0, profit: 80 })
    job.invoices[0]!.lines.push(line('Something else', 10))
    expect(invoiceLinesFor(job, '2-SE-00020').map((l) => l.myr)).toEqual([10])
  })

  it('finds a job by its container seal, also when an older container has none', () => {
    const job = newJob('sea_import', 'SI-1')
    job.containers = [{ no: 'TEST1111111', delivery: '', advise: '', place: '' }, { no: 'TEST2222222', seal: 'SL998', delivery: '', advise: '', place: '' }]
    expect(matches(job, 'sl998')).toBe(true)
    expect(matches(job, 'sl999')).toBe(false)
  })
})
