import { describe, expect, it } from 'vitest'
import { CHARGES } from './charges'
import { newJob, overPlan, totals, type Job, type SupplierInvoice } from './job'
import type { JobType } from './jobTypes'
import { breakdown, daysSince, isBilled, isReadyToBill, moneyDate, moneyOf, monthBefore, summary, toPay } from './money'

const [FREIGHT, HAULAGE] = CHARGES.sea_export.map((c) => c.id) as [string, string]
const job = (change: Partial<Job> = {}, type: JobType = 'sea_export'): Job => ({ ...newJob(type, 'X'), ...change })
const invoice = (invoiceNo: string, myr: number, chargeId = FREIGHT, more: Partial<SupplierInvoice> = {}): SupplierInvoice => ({
  invoiceNo, date: '2030-01-05', fileName: '', lines: [{ name: 'Test', currency: 'MYR', rate: 1, foreign: null, myr, chargeId }], ...more,
})
const priced = (amount: number, cost: number, fields: Record<string, string> = {}) => job({ fields, charges: { [FREIGHT]: { amount, cost } } })

describe('planned costs', () => {
  it('count until the real cost is in, and never twice', () => {
    const j = job({ charges: { [FREIGHT]: { planned: 100, amount: 300 }, [HAULAGE]: { planned: 50 } } })
    expect(totals(j)).toMatchObject({ cost: 150, estimated: 150, profit: 150 })
    j.invoices = [invoice('A', 120)]
    expect(totals(j)).toMatchObject({ cost: 170, estimated: 50, profit: 130 })
    j.charges[HAULAGE] = { planned: 50, cost: 0 }
    expect(totals(j)).toMatchObject({ cost: 120, estimated: 0 })
  })
  it('flag an invoice that is higher, and by how much', () => {
    const j = job({ charges: { [FREIGHT]: { planned: 100 }, [HAULAGE]: { planned: 80 } }, invoices: [invoice('A', 70), invoice('B', 50.5), invoice('C', 80, HAULAGE)] })
    expect(overPlan(j)).toEqual([{ chargeId: FREIGHT, label: CHARGES.sea_export[0]!.label, planned: 100, actual: 120.5, over: 20.5 }])
    j.invoices[0]!.paidByCustomer = true
    expect(overPlan(j)).toEqual([])
  })
})

describe('money of a job', () => {
  it('converts USD at the rate of the job, and waits for one', () => {
    const j = job({ charges: { [FREIGHT]: { amountUsd: 100, costUsd: 80, amount: 10 } } })
    expect(moneyOf(j)).toMatchObject({ state: 'rate', selling: null, profit: null })
    j.fxRate = 4
    expect(moneyOf(j)).toMatchObject({ state: 'counted', selling: 410, cost: 320, profit: 90 })
    expect(moneyOf(j).margin).toBeCloseTo(21.95, 2)
  })
  it('does not call a job without selling prices a loss', () => {
    const rows = [moneyOf(job({ invoices: [invoice('A', 900)] })), moneyOf(priced(200, 150)), moneyOf(job())]
    expect(rows.map((r) => [r.state, r.profit])).toEqual([['unpriced', null], ['counted', 50], ['empty', null]])
    expect(summary(rows)).toMatchObject({ jobs: 1, selling: 200, cost: 150, profit: 50, margin: 25, billed: 0 })
    expect(summary([]).margin).toBeNull()
  })
  it('counts an import on its ETA and an export on its ETD', () => {
    const fields = { etdPol: '2030-01-30', etaPod: '2030-02-09' }
    expect(moneyDate(job({ fields }, 'sea_import'))).toBe('2030-02-09')
    expect(moneyDate(job({ fields }))).toBe('2030-01-30')
    expect(moneyDate(job({ createdAt: '2030-03-04T05:00:00Z' }, 'transport'))).toBe('2030-03-04')
  })
})

it('finds jobs that are done but not billed', () => {
  const steps = Object.fromEntries(['booking', 'job_sheet', 'haulier', 'si', 'bl', 'carrier_invoice', 'haulier_invoice'].map((s) => [s, '2030-01-01']))
  expect(isReadyToBill(job())).toBe(false)
  expect(isReadyToBill(job({ steps }))).toBe(true)
  expect(isReadyToBill(job({ completed: true }, 'transport'))).toBe(true)
  expect(isReadyToBill(job({ steps, fields: { invoiceNo: 'INV-1' } }))).toBe(false)
  expect(isBilled(job({ steps: { im_bill_customer: '2030-01-01' } }, 'sea_import'))).toBe(true)
})

it('lists supplier invoices still to pay, oldest first', () => {
  const j = job({ invoices: [invoice('NEW', 5, FREIGHT, { date: '2030-02-01' }), invoice('PAID', 6, FREIGHT, { paidOn: '2030-01-09' }), invoice('THEIRS', 7, FREIGHT, { paidByCustomer: true }), invoice('OLD', 8)] })
  expect(toPay([j]).map((x) => [x.invoice.invoiceNo, x.total])).toEqual([['OLD', 8], ['NEW', 5]])
  expect(daysSince('2030-01-05', new Date(2030, 1, 4, 23))).toBe(30)
})

it('groups by customer, carrier and lane, however they are written', () => {
  const rows = [
    priced(300, 100, { billTo: 'Example Sdn. Bhd.', carrier: 'CMA CGM Asia Shipping', pol: 'PORT KELANG', pod: 'QINGDAO, CHINA' }),
    priced(100, 90, { billTo: 'EXAMPLE SDN BHD', carrier: 'CMA CGM', pol: 'Port Klang', pod: 'Qingdao' }),
    priced(100, 130, { billTo: 'Other Bhd' }),
  ].map(moneyOf)
  expect(breakdown(rows, 'customer').map((g) => [g.name, g.jobs, g.profit])).toEqual([['Example Sdn. Bhd.', 2, 210], ['Other Bhd', 1, -30]])
  expect(breakdown(rows, 'carrier').map((g) => g.name)).toEqual(['CMA CGM', 'Carrier not set'])
  expect(breakdown(rows, 'lane').map((g) => g.name)).toEqual(['Port Klang → Qingdao', 'Route not set'])
})

it('knows the month before', () => expect([monthBefore('2030-01'), monthBefore('2030-12')]).toEqual(['2029-12', '2030-11']))
