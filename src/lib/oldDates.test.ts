import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { useJobStore } from '../stores/jobs'
import type { ParsedDoc } from './documents'
import type { FileKind, StoredFile } from './files'
import { fixOldDates } from './oldDates'

const WRONG = '2030-12-28'
const file = (kind: FileKind, refNo: string): StoredFile => ({ id: kind, kind, refNo, name: `${kind}.pdf`, size: 1, hash: kind, date: WRONG })
const doc = (docType: string, refNo: string, date: string) => ({ kind: 'shipping', docType, refNo, date, blNo: '', fields: {}, containers: [] }) as unknown as ParsedDoc
const DOCS: Record<string, ParsedDoc> = {
  bl: doc('bl', 'B1', '2030-11-27'), noa: doc('noa', 'B1', '2030-12-21'),
  booking: { kind: 'booking', date: '2030-11-11', fields: {}, missing: [] },
}
const reader = () => vi.fn(async (f: StoredFile) => DOCS[f.id] ?? Promise.reject(new Error('gone')))
let store: ReturnType<typeof useJobStore>
beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  store = useJobStore()
})

it('reads the stored PDFs of an old import job once, and corrects its steps', async () => {
  const id = await store.create('sea_import', 'OLD', (j) => {
    j.steps = { im_bl: WRONG, im_job_sheet: WRONG, im_noa: WRONG, im_eta: WRONG, im_inv_pkl: WRONG, im_k1: WRONG }
    j.files = [file('bl', 'B1'), file('noa', 'B1'), file('packing_list', 'P1')]
    j.received = (['bl', 'noa', 'packing_list'] as const).map((type) => ({ type, refNo: type === 'packing_list' ? 'P1' : 'B1', fileName: `${type}.pdf`, date: WRONG }))
  })
  await fixOldDates(store, reader())
  // The packing list can't be opened, and nothing proves the K1.
  expect(store.byId(id)!.steps).toEqual({ im_bl: '2030-11-27', im_job_sheet: '2030-11-27', im_noa: '2030-12-21', im_eta: '2030-12-21', im_inv_pkl: WRONG, im_k1: WRONG })
  const again = reader()
  const before = JSON.stringify(store.byId(id))
  await fixOldDates(store, again)
  expect(again.mock.calls.map(([f]) => f.kind)).toEqual(['packing_list'])
  expect(JSON.stringify(store.byId(id))).toBe(before)
})

it('corrects old export jobs, but keeps a haulier step ticked on another day', async () => {
  const invoice = (kind: 'carrier' | 'haulier', date: string) => ({ kind, invoiceNo: kind, date, fileName: '', lines: [] })
  const booked = await store.create('sea_export', 'E1', (j) => {
    j.bookingFile = 'booking.pdf'
    j.files = [file('booking', 'K1')]
    j.invoices = [invoice('haulier', '2030-12-10')]
    j.steps = { booking: WRONG, job_sheet: WRONG, haulier: '2030-12-05', haulier_invoice: WRONG }
  })
  const fromInvoice = await store.create('sea_export', 'E2', (j) => {
    j.invoices = [invoice('carrier', '2030-12-23')]
    j.steps = { booking: WRONG, job_sheet: WRONG, carrier_invoice: WRONG }
  })
  await fixOldDates(store, reader())
  expect(store.byId(booked)!.steps).toEqual({ booking: '2030-11-11', job_sheet: '2030-11-11', haulier: '2030-12-05', haulier_invoice: '2030-12-10' })
  expect(store.byId(fromInvoice)!.steps).toEqual({ booking: '2030-12-23', job_sheet: '2030-12-23', carrier_invoice: '2030-12-23' })
})
