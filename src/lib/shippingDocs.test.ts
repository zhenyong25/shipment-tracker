import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { applyInvoice, applyShippingDoc, useJobStore } from '../stores/jobs'
import { parseDocument, suggestCharge, type InvoiceDoc } from './documents'
import { customer, documentDate, dueLabel, ourInvoices, toDateString, totals } from './job'
import type { TextItem } from './pdfText'
import { matchShippingDoc, sameValue, type ShippingDoc } from './shippingDocs'

// Made-up documents, laid out like the real ones.
const page = (...rows: [x: number, y: number, text: string][]): TextItem[] => rows.map(([x, y, text]) => ({ x, y, text }))

const BL = page(
  [361, 799, 'WAYBILL'], [504, 795, 'WAYBILL NUMBER'], [516, 779, 'TST0000001'], [511, 825, 'VOYAGE NUMBER'], [498, 811, 'V001S/V001'],
  [5, 822, 'SHIPPER'], [6, 811, 'EXAMPLE PANELS LTD'], [6, 802, '1 TEST ROAD'], [6, 752, 'CONSIGNEE'], [6, 739, 'SAMPLE IMPORTS SDN BHD'],
  [55, 577, 'VESSEL'], [6, 569, 'TEST VESSEL'], [179, 577, 'PORT OF LOADING'], [133, 569, 'TIANJIN'], [325, 577, 'PORT OF DISCHARGE'], [283, 569, 'PORT KELANG'],
  [3, 515, 'TSTU1234567'], [119, 515, '1'], [128, 515, 'x'], [138, 515, '40HC'], [167, 515, '18'], [181, 515, 'PALLETS'], [426, 515, '1000.500'], [493, 515, '3700'], [541, 515, '20.500'],
  [167, 497, 'TEST'], [195, 497, 'PANELS'],
  [3, 480, 'TSTU7654321'], [138, 480, '40HC'], [167, 480, '2'], [181, 480, 'PALLETS'], [426, 480, '500.000'], [541, 480, '10.000'],
  [127, 362, 'Shipped'], [166, 362, 'on'], [180, 362, 'Board'], [281, 362, '27-NOV-2030'],
  [0, 42, 'PLACE AND DATE OF ISSUE'], [170, 42, 'TIANJIN'], [243, 42, '28 NOV 2030'],
)
const NOA = page(
  [201, 755, 'ARRIVAL NOTICE'], [23, 750, '21-DEC-2030'], [23, 645, 'VESSEL / VOY-NO /POD ETA:'], [159, 646, 'TEST VESSEL'], [304, 646, 'V001S'], [450, 646, '24-DEC-30'],
  [23, 598, 'POL/POD/IMPORT ABP:'], [167, 599, 'TIANJIN XINGANG'], [302, 599, 'PORT KLANG (WESTPORT TERMINAL)'],
  [23, 584, 'B/L-NO / DEST / TYPE:'], [167, 586, 'TST0000001'], [23, 556, 'CONSIGNEE:'], [168, 558, 'SAMPLE IMPORTS SDN BHD'],
)
const tradeDoc = (title: string, date = '2030-10-21') => page(
  [29, 640, 'Date'], [70, 640, '：'], [123, 640, date],
  [192, 786, 'EXAMPLE PANELS LTD'], [200, 685, title], [388, 640, 'Invoice No.:'], [459, 640, 'INV-0001-'],
  [29, 609, 'Messrs'], [58, 609, '：'], [123, 609, 'Sample Imports Sdn Bhd'], [388, 609, 'Customer PO No.'], [459, 609, '：PO-1'],
  [307, 349, 'PC'], [29, 262, 'Country of Origin'], [97, 262, '：China'], [29, 243, 'Hs Code'], [64, 243, '：85414300'],
)
const CI = [...tradeDoc('Commercial Invoice'), ...page([29, 486, 'Trade Term'], [123, 486, 'CIF'], [183, 486, 'under INCOTERMS 2020'], [537, 382, 'USD'], [118, 310, 'Total'], [261, 311, '594'], [526, 311, '9,000.50'])]
const PL = [...tradeDoc('Packing List', '2030-10-23'), ...page([355, 504, 'Gross Weight'], [432, 504, 'No. of'], [503, 504, 'MEAS'], [48, 419, 'Total'], [205, 419, '594'], [306, 419, '1,400'], [365, 419, '1,500.5'], [439, 419, '20'], [507, 419, '30.5'])]
const FORM_E = page(
  [418, 728, 'FORM E'], [381, 752, 'CERTIFICATE OF ORIGIN'], [311, 786, 'Reference No.:'], [361, 786, '0000000000001'], [396, 692, "THE PEOPLE'S REPUBLIC OF CHINA"],
  [51, 727, "2.Products consigned to (Consignee's name,address,country)"], [57, 719, 'SAMPLE IMPORTS SDN BHD'],
  [61, 608, "Vessel's name / Aircraft etc."], [61, 600, 'TEST VESSEL V001S/V001'], [516, 571, '10.Number,'], [526, 561, 'date of'], [526, 551, 'Invoices'],
  [514, 515, 'INV-'], [514, 507, '0001-'], [514, 491, 'OCT.21,2030'],
)
const freight = (sst: string, total: string) => page(
  [21, 805, 'CMA CGM Asia Shipping Pte. Ltd'], [299, 734, 'INVOICE'], [299, 724, 'MYTEST0001'], [24, 728, 'Bill of Lading:'], [81, 728, 'TST0000001'],
  [297, 707, 'Date: 21-DEC-2030'], [299, 694, 'Invoice To:'], [368, 695, 'SAMPLE IMPORTS SDN BHD'], [301, 586, 'Discharge Port:'], [390, 585, 'PORT KLANG'],
  [75, 516, 'Charge Description'],
  [65, 507, 'Terminal Handling Charge (DTHC) at'], [397, 505, 'MYR'], [466, 505, '970.00'], [545, 505, '970.00'], [65, 498, 'destination'],
  [65, 490, 'Documentation Fee at destination'], [397, 489, 'MYR'], [466, 488, '240.00'], [545, 488, '240.00'],
  [404, 430, 'Currency Charge Totals'], [455, 398, 'Total SST'], [556, 397, sst], [424, 387, 'Total Including Tax'], [538, 386, total],
)
const read = (items: TextItem[]) => parseDocument(items) as ShippingDoc
const invoice = parseDocument(freight('0.00', '1,210.00')) as InvoiceDoc

describe('import documents', () => {
  it('reads a waybill and adds up its containers', async () => {
    const doc = read(BL)
    expect(doc).toMatchObject({ docType: 'bl', blNo: 'TST0000001', containers: ['TSTU1234567', 'TSTU7654321'] })
    expect(doc.fields).toMatchObject({
      vessel: 'TEST VESSEL / V001S', pol: 'TIANJIN', pod: 'PORT KELANG', etdPol: '2030-11-27', shipper: 'EXAMPLE PANELS LTD', consignee: 'SAMPLE IMPORTS SDN BHD',
      description: 'TEST PANELS', volume: '2 x 40HC', packages: '20 PALLETS', weight: '1,500.5 KGS', measurement: '30.5 CBM',
    })
  })
  it('reads the arrival notice', async () => {
    expect(read(NOA)).toMatchObject({ docType: 'noa', blNo: 'TST0000001', fields: { etaPod: '2030-12-24', vessel: 'TEST VESSEL / V001S', pod: 'PORT KLANG (WESTPORT TERMINAL)' } })
  })
  it('reads the commercial invoice, without the PO number beside the consignee', async () => {
    expect(read(CI)).toMatchObject({ docType: 'commercial_invoice', refNo: 'INV-0001-', fields: { consignee: 'Sample Imports Sdn Bhd', invoiceValue: 'USD 9,000.50', term: 'CIF', quantity: '594 PC', hsCode: '85414300', originCountry: 'China' } })
  })
  it('reads the packing list', async () => {
    expect(read(PL)).toMatchObject({ docType: 'packing_list', fields: { weight: '1,500.5 KGS', packages: '20 PALLETS', measurement: '30.5 CBM' } })
  })
  it('reads Form E, joining an invoice number that is split over rows', async () => {
    expect(read(FORM_E)).toMatchObject({ docType: 'form_e', fields: { formENo: '0000000000001', supplierInvoiceNo: 'INV-0001-', vessel: 'TEST VESSEL / V001S', originCountry: 'CHINA' } })
  })
  it('reads a CMA CGM invoice, without the invoice number beside the BL number', async () => {
    expect(invoice).toMatchObject({ source: 'carrier', direction: 'import', invoiceNo: 'MYTEST0001', date: '2030-12-21', blNo: 'TST0000001', billedTo: 'SAMPLE IMPORTS SDN BHD', totalMatches: true })
    expect(invoice.lines.map((l) => [l.name, l.myr])).toEqual([['Terminal Handling Charge (DTHC) at destination', 970], ['Documentation Fee at destination', 240]])
  })
  it('adds SST as its own line, and notices when the total is off', async () => {
    expect(parseDocument(freight('72.60', '1,282.60'))).toMatchObject({ totalMatches: true, lines: [{}, {}, { name: 'SST', myr: 72.6 }] })
    expect(parseDocument(freight('0.00', '1,300.00'))).toMatchObject({ totalMatches: false })
  })
  it('suggests the delivery order line for an import documentation fee, but asks for a check', async () => {
    const { chargeId, sure } = suggestCharge('sea_import', 'Documentation Fee at destination', 'carrier')
    expect(chargeId).not.toBe('')
    expect(sure).toBe(false)
  })
})

describe('matching import documents to jobs', () => {
  let store: ReturnType<typeof useJobStore>
  let id: string
  const job = () => store.byId(id)!
  beforeEach(async () => {
    localStorage.clear()
    setActivePinia(createPinia())
    store = useJobStore()
    id = await store.create('sea_import', 'SI-TEST', (j) => applyShippingDoc(j, read(BL), 'bl.pdf'))
  })
  const add = async (items: TextItem[]) => {
    const doc = read(items)
    expect(matchShippingDoc(doc, store.jobs)?.job.id).toBe(id)
    await store.update(id, (j) => applyShippingDoc(j, doc, 'x.pdf'))
  }

  it('puts a whole set on one job and ticks the right steps', async () => {
    expect(Object.keys(job().steps).sort()).toEqual(['im_bl', 'im_job_sheet'])
    expect(customer(job())).toBe('SAMPLE IMPORTS SDN BHD')
    await add(NOA)
    expect(job().fields.etaPod).toBe('2030-12-24')
    await add(PL)
    expect(job().steps.im_inv_pkl).toBeFalsy()
    await add(FORM_E)
    await add(CI)
    expect(job().steps.im_inv_pkl).toBeTruthy()
    expect(job().received).toHaveLength(5)
    await add(CI)
    expect(job().received).toHaveLength(5)
  })
  it('dates each step by its document, and puts right a date from the day it was ticked', async () => {
    expect(job().steps).toEqual({ im_bl: '2030-11-28', im_job_sheet: '2030-11-28' })
    await store.update(id, (j) => { j.steps = { im_bl: '2031-01-01', im_noa: '2031-01-01' } })
    for (const items of [NOA, PL, CI, BL]) await add(items)
    expect(job().steps).toEqual({ im_bl: '2030-11-28', im_job_sheet: '2030-11-28', im_noa: '2030-12-21', im_eta: '2030-12-21', im_inv_pkl: '2030-10-23' })
    expect(documentDate(job(), 'im_k1')).toBe('')
  })
  it('uses the day it was added when the document has no date', async () => {
    const other = await store.create('sea_import', 'SI-NODATE', (j) => applyShippingDoc(j, { ...read(BL), date: '' }, 'x.pdf'))
    expect(store.byId(other)!.steps.im_bl).toBe(toDateString(new Date()))
  })
  it('does not guess when two jobs fit, or when the BL number is new', async () => {
    const other = read(NOA)
    expect(matchShippingDoc({ ...other, blNo: 'TST9999999' }, store.jobs)).toBeUndefined()
    await store.create('sea_import', 'SI-TWIN', (j) => applyShippingDoc(j, { ...read(BL), blNo: 'TST0000002' }, 'bl2.pdf'))
    expect(matchShippingDoc(read(PL), store.jobs)).toBeUndefined()
  })
  it('keeps an invoice the customer pays out of the costs', async () => {
    const { chargeId } = suggestCharge('sea_import', invoice.lines[0]!.name, 'carrier')
    const lines = invoice.lines.map((l) => ({ ...l, chargeId }))
    const base = { supplier: 'CMA CGM', date: invoice.date, fileName: 'f.pdf', lines }
    await store.update(id, (j) => applyInvoice(j, { ...base, invoiceNo: 'A', paidByCustomer: true }, invoice.fields, []))
    expect(totals(job()).cost).toBe(0)
    expect(ourInvoices(job())).toHaveLength(0)
    await store.update(id, (j) => applyInvoice(j, { ...base, invoiceNo: 'B' }, invoice.fields, []))
    expect(totals(job()).cost).toBe(1210)
  })
  it('warns about the K1 near the ETA', async () => {
    await add(NOA)
    expect(dueLabel(job(), new Date(2030, 11, 20))).toBe('')
    expect(dueLabel(job(), new Date(2030, 11, 21))).toBe('K1 due')
    await store.update(id, (j) => { j.steps.im_k1 = '2030-12-21' })
    expect(dueLabel(job(), new Date(2030, 11, 21))).toBe('')
  })
  it('compares values however they are written', async () => {
    expect(sameValue('pod', 'PORT KELANG', 'PORT KLANG (WESTPORT TERMINAL)')).toBe(true)
    expect(sameValue('weight', '23,106.6 KGS', '23106.600 KGS')).toBe(true)
    expect(sameValue('weight', '23,106.6 KGS', '22,275 KGS')).toBe(false)
  })
})
