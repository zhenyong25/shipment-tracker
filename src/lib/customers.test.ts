import { expect, it } from 'vitest'
import { accountOf, accounts, creditWarning, owedOn, type Customer } from './customers'
import { newJob, type Job } from './job'

const now = new Date(2030, 5, 1)
const job = (no: string, billTo: string, more: Partial<Job> = {}): Job => ({ ...newJob('sea_export', no), fields: { billTo }, ...more })
const billed = (no: string, date: string, amount: number, more: Partial<Job> = {}) => job(no, 'Example Sdn Bhd', { bill: { no, date, amount }, steps: { bill_customer: date }, ...more })
const info = (more: Partial<Customer> = {}): Customer => ({ id: 'c', name: 'EXAMPLE SDN. BHD.', ...more })

it('sorts what is owed by age', () => {
  const jobs = [billed('1', '2030-05-31', 100), billed('2', '2030-04-20', 200), billed('3', '2030-03-15', 300), billed('4', '2029-12-01', 400, { receipts: [{ id: 'r', date: '2030-01-01', amount: 150 }] }), billed('5', '2030-05-01', 50, { receipts: [{ id: 'r', date: '2030-05-02', amount: 50 }] })]
  const a = accounts(jobs, [info()], now)
  expect(a).toHaveLength(1)
  expect(a[0]).toMatchObject({ owed: 850, buckets: [100, 200, 300, 250], overdue: 750 })
  expect(a[0]!.open.map((o) => o.job.jobNo)).toEqual(['4', '3', '2', '1'])
  expect(a[0]!.paid).toHaveLength(1)
})

it('uses the selling price without an invoice made here, and says when it is not known', () => {
  const j = job('1', 'X', { steps: { bill_customer: '2030-05-01' }, charges: { '1-SE-00001': { amount: 500 } } })
  expect(owedOn(j, 30, now)).toMatchObject({ total: 500, owed: 500, days: 31, overdue: true })
  expect(owedOn(j, 60, now)!.overdue).toBe(false)
  expect(accountOf('x', [job('2', 'X', { steps: { bill_customer: '2030-05-01' } })], [], now)!.unknown).toHaveLength(1)
  expect(owedOn(job('3', 'X'), 30, now)).toBeUndefined()
})

it('warns only over the limit, with what is not billed yet', () => {
  const jobs = [billed('1', '2030-05-31', 900), job('2', 'Example Sdn Bhd', { charges: { '1-SE-00001': { amount: 200 } } })]
  expect(creditWarning('example sdn bhd', jobs, [info({ limit: 1000 })], now)).toBe('They owe RM 900.00, RM 200.00 is not billed yet. Their limit is RM 1,000.00.')
  expect(creditWarning('example sdn bhd', jobs, [info({ limit: 1100 })], now)).toBe('')
  expect(creditWarning('example sdn bhd', jobs, [info()], now)).toBe('')
  expect(creditWarning('', jobs, [info({ limit: 0 })], now)).toBe('')
})
