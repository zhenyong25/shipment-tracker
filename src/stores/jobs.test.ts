import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { applyBooking, applyInvoice, removeInvoice, useJobStore } from './jobs'
import { CHARGES } from '../lib/charges'
import { dueLabel, nextStep, totals, type SupplierInvoice } from '../lib/job'

const freight = CHARGES.sea_export[0]!.id
const invoice = (no = 'INV1'): SupplierInvoice => ({
  invoiceNo: no, date: '2030-01-05', fileName: 'x.pdf', lines: [{ name: 'OCEAN FREIGHT', currency: 'USD', rate: 4.2565, foreign: 20, myr: 85.13, chargeId: freight }],
})
const freshStore = () => {
  setActivePinia(createPinia())
  return useJobStore()
}
beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

it('opens a job sheet from a booking, and keeps it after a reload', async () => {
  const store = freshStore()
  const id = await store.create('sea_export', 'J1', (j) => applyBooking(j, { bookingNo: 'BK1', vessel: 'DEMO' }, 'b.pdf'))
  const job = freshStore().byId(id)!
  expect(job.fields.vessel).toBe('DEMO')
  expect(Object.keys(job.steps)).toEqual(['booking', 'job_sheet'])
  expect(nextStep(job)?.id).toBe('haulier')
})

it('finds the job by booking or MBL number, never by a near match', async () => {
  const store = freshStore()
  await store.create('sea_export', 'J1', (j) => (j.fields.bookingNo = 'SNKO276'))
  await store.create('sea_export', 'J2', (j) => (j.fields.mblNo = 'SNKO300'))
  expect(store.byBlNo('snko276')?.jobNo).toBe('J1')
  expect(store.byBlNo('SNKO300')?.jobNo).toBe('J2')
  expect(store.byBlNo('SNKO275')).toBeUndefined()
  expect(store.byBlNo('')).toBeUndefined()
})

it('adds invoice costs to the costing, and only fills blank shipment details', async () => {
  const store = freshStore()
  const id = await store.create('sea_export', 'J1', (j) => (j.fields.vessel = 'KEEP ME'))
  await store.update(id, (j) => applyInvoice(j, invoice(), { vessel: 'OTHER', pod: 'QINGDAO' }, ['ABCU1234567']))
  await store.update(id, (j) => (j.charges[freight] = { cost: 10, amount: 150 }))
  const job = store.byId(id)!
  expect(job.fields).toMatchObject({ vessel: 'KEEP ME', pod: 'QINGDAO' })
  expect(job.steps.carrier_invoice).toBeTruthy()
  expect(totals(job)).toMatchObject({ cost: 95.13, amount: 150, profit: 54.87 })
  expect(() => store.assertNewInvoice('inv1')).toThrow('already in job J1')
  await store.update(id, (j) => removeInvoice(j, 'INV1'))
  expect(totals(store.byId(id)!).cost).toBe(10)
  expect(store.byId(id)!.steps.carrier_invoice).toBeUndefined()
})

it('gives no profit for USD entries until there is a rate', async () => {
  const store = freshStore()
  const id = await store.create('sea_export', 'J1', (j) => (j.charges[freight] = { costUsd: 100, amountUsd: 120 }))
  expect(totals(store.byId(id)!).profit).toBeNull()
  await store.update(id, (j) => (j.fxRate = 4.25))
  expect(totals(store.byId(id)!).profit).toBe(85)
})

it('numbers jobs per type and month, and rejects a number already used', async () => {
  const store = freshStore()
  const now = new Date(2026, 11, 28)
  expect(store.suggestJobNo('sea_export', now)).toBe('SE-2612-001')
  await store.create('sea_export', 'SE-2612-009')
  expect(store.suggestJobNo('sea_export', now)).toBe('SE-2612-010')
  expect(store.suggestJobNo('air_import', now)).toBe('AI-2612-001')
  await expect(store.create('sea_export', 'se-2612-009')).rejects.toThrow('already used')
})

it('warns about the SI near the cut-off, until it is ticked', async () => {
  const store = freshStore()
  const id = await store.create('sea_export', 'J1', (j) => Object.assign(j.fields, { etdPol: '2030-01-11', siCutoff: '2030-01-08T12:00' }))
  expect(dueLabel(store.byId(id)!, new Date(2030, 0, 4))).toBe('')
  expect(dueLabel(store.byId(id)!, new Date(2030, 0, 5))).toBe('SI due')
  await store.update(id, (j) => (j.steps.si = '2030-01-05'))
  expect(dueLabel(store.byId(id)!, new Date(2030, 0, 5))).toBe('')
})

it('leaves the job unchanged when saving fails', async () => {
  const store = freshStore()
  const id = await store.create('sea_export', 'J1')
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  await expect(store.update(id, (j) => (j.fields.vessel = 'X'))).rejects.toThrow('full')
  expect(store.byId(id)!.fields.vessel).toBeUndefined()
})

it('sets unreadable data aside instead of losing it', async () => {
  localStorage.setItem('shipment-tracker:jobs:v1', '{broken')
  expect(freshStore().jobs).toEqual([])
  expect(localStorage.getItem('shipment-tracker:jobs:v1:unreadable')).toBe('{broken')
})

it('runs an import job through its own steps', async () => {
  const store = freshStore()
  const charge = CHARGES.sea_import[0]!.id
  const agent = (no: string): SupplierInvoice => ({ ...invoice(no), kind: 'agent', lines: [{ ...invoice().lines[0]!, chargeId: charge }] })
  const id = await store.create('sea_import', 'I1', (j) => Object.assign(j.fields, { etdPol: '2020-01-01' }))
  expect(nextStep(store.byId(id)!)?.id).toBe('im_bl')
  expect(dueLabel(store.byId(id)!)).toBe('')
  await store.update(id, (j) => { applyInvoice(j, agent('A1')); applyInvoice(j, agent('A2')) })
  expect(Object.keys(store.byId(id)!.steps)).toEqual(['im_agent_invoice'])
  await store.update(id, (j) => applyInvoice(j, { ...agent('T1'), kind: 'haulier' }))
  expect(Object.keys(store.byId(id)!.steps).sort()).toEqual(['im_agent_invoice', 'im_transport', 'im_transport_invoice'])
  await store.update(id, (j) => removeInvoice(j, 'A1'))
  expect(store.byId(id)!.steps.im_agent_invoice).toBeTruthy()
  await store.update(id, (j) => { removeInvoice(j, 'A2'); removeInvoice(j, 'T1') })
  expect(Object.keys(store.byId(id)!.steps)).toEqual(['im_transport'])
})

it('dates export steps by the booking and the invoices, and keeps the day the haulier was arranged', async () => {
  const store = freshStore()
  const id = await store.create('sea_export', 'J1', (j) => applyBooking(j, { bookingNo: 'BK1' }, 'b.pdf', '2030-01-02'))
  const steps = () => store.byId(id)!.steps
  expect(steps()).toEqual({ booking: '2030-01-02', job_sheet: '2030-01-02' })
  await store.update(id, (j) => { j.steps.haulier = '2030-01-03'; j.steps.carrier_invoice = '2030-02-01' })
  await store.update(id, (j) => applyInvoice(j, invoice()))
  await store.update(id, (j) => applyInvoice(j, { ...invoice('INV2'), date: '2030-01-09' }))
  await store.update(id, (j) => applyInvoice(j, { ...invoice('H1'), kind: 'haulier', date: '2030-01-07' }))
  expect(steps()).toEqual({ booking: '2030-01-02', job_sheet: '2030-01-02', haulier: '2030-01-03', carrier_invoice: '2030-01-09', haulier_invoice: '2030-01-07' })
  await store.update(id, (j) => removeInvoice(j, 'INV2'))
  expect(steps().carrier_invoice).toBe('2030-01-05')
})
