import { expect, it } from 'vitest'
import { CHARGES } from './charges'
import { newJob, type Job } from './job'
import { blocker, draft, draftTotal, invoiceLines, outgoingFor, unprintable } from './outgoing'

const [FREIGHT, OTHER] = CHARGES.sea_import.map((c) => c.id) as [string, string]
const job = (change: Partial<Job> = {}): Job => ({ ...newJob('sea_import', 'SI-1'), ...change })
const value = (d: ReturnType<typeof draft>, label: string) => d.rows.find((r) => r.label === label)?.value

it('offers the documents that fit the job', () => {
  expect(outgoingFor(job())).toEqual(['arrival', 'invoice'])
  expect(outgoingFor(newJob('sea_export', 'X'))).toEqual(['si', 'invoice'])
  expect(outgoingFor(newJob('transport', 'X'))).toEqual(['invoice'])
})
it('bills the selling prices only, with USD at the rate of the job', () => {
  const j = job({ charges: { [FREIGHT]: { amount: 100, cost: 60, amountUsd: 10 }, [OTHER]: { cost: 999, planned: 5 } } })
  expect(blocker('invoice', j)).toContain('USD rate')
  j.fxRate = 4.15
  expect(blocker('invoice', j)).toBe('')
  expect(invoiceLines(j).map((l) => l.amount)).toEqual([100, 41.5])
  const d = draft('invoice', j)
  expect(draftTotal({ ...d, sst: 8.5 })).toBe(150)
  // What we pay must never reach a customer.
  expect(JSON.stringify(d)).not.toMatch(/999|60/)
  expect(blocker('invoice', job())).toContain('no selling prices')
})
it('fills a notice of arrival from the job', () => {
  const d = draft('arrival', job({ fields: { consignee: 'Example Sdn Bhd', etaPod: '2030-01-05', mblNo: 'BL1' }, freeDays: 5, containers: [{ no: 'TEST1', delivery: '', advise: '', place: '' }] }))
  expect(d.to).toBe('Example Sdn Bhd')
  expect([value(d, 'MBL no'), value(d, 'ETA'), value(d, 'Last free day')]).toEqual(['BL1', '5 Jan 2030', '9 Jan 2030 (from the ETA)'])
  expect(d.containers).toEqual([{ no: 'TEST1', seal: '' }])
})
it('warns about letters the PDF fonts lack', () => {
  const d = draft('arrival', job({ fields: { shipper: '青岛 Test – “A”' } }))
  expect(unprintable(d)).toBe('青岛')
})
