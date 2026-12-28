import { describe, expect, it } from 'vitest'
import { CHARGES } from './charges'
import { parseDocument, suggestCharge, type BookingDoc, type InvoiceDoc, type TextItem } from './documents'

// Made-up documents that follow the layout of the carrier's PDFs.
const at = (x: number, y: number, text: string): TextItem => ({ x, y, text })

const booking = (closing = ''): TextItem[] => [
  at(55, 745, 'Booking Confirmation'),
  at(67, 673, 'Booking No'), at(127, 673, 'SNKO000000000001'), at(327, 673, 'PIC'), at(373, 679, 'SOMEONE /'),
  at(67, 632, 'Commodity'), at(127, 632, 'TEST GOODS'),
  at(60, 593, 'VSL Name/Voy'), at(127, 593, 'DEMO VESSEL // 100E'),
  at(78, 555, 'E.T.D'), at(127, 555, '2030-01-11'), at(323, 555, 'E.T.A'), at(373, 555, '2030-01-18'),
  at(59, 537, 'Port of Loading'), at(127, 537, 'PORT KLANG (WEST), MALAYSIA'), at(300, 537, 'Port of Discharge QINGDAO, CHINA'),
  at(70, 462, "Cntr Q'TY"), at(127, 462, "20'x2"), at(307, 462, 'Special CNTR'),
  at(63, 443, 'CNTR Closing'), ...(closing ? [at(127, 443, closing)] : []), at(309, 443, 'DOC Closing'),
]

const charge = (y: number, name: string, cur: string, ...cells: string[]) =>
  [at(51, y, name), at(271, y, cur), ...cells.map((c, i) => at([324, 385, 445, 506, 562][i]!, y, c))]

const invoice = (total = '1,190.13'): TextItem[] => [
  at(274, 714, 'INVOICE'),
  at(418, 696, 'INVOICE NO :'), at(492, 697, 'P000000000001'), at(418, 680, 'ISSUED DATE :'), at(492, 680, '2030-01-05'),
  at(51, 621, 'Vessel Name:'), at(122, 621, 'DEMO VESSEL'), at(321, 621, 'Voyage:'), at(368, 621, '100E'), at(442, 621, 'Shipment:'), at(493, 621, '2030-01-11'),
  at(51, 599, 'SNKO000000000001'), at(321, 607, 'Loading Port'), at(378, 607, ':'), at(392, 608, 'PORT KLANG, MALAYSIA'),
  at(321, 595, 'Dischaging Port :'), at(394, 597, 'QINGDAO, CHINA'),
  ...charge(540, "OCEAN FREIGHT(20')", 'USD', '4.2565', '20.00', '85.13', '0.00', '85.13'),
  ...charge(523, 'LOADING DOCUMENTATION FEE(LDF)', 'MYR', '1.0000', '-', '1,000.00', '60.00', '1,060.00'),
  ...charge(505, 'AFR SURCHARGE(AFS)', 'MYR', '1.0000', '-', '45.00', '0.00', '45.00'),
  at(51, 405, 'ABCU1234567, ABCU7654321'),
  at(51, 349, 'INVOICE TOTAL AMOUNT'), at(306, 349, 'USD'), at(382, 349, '20.00'), at(437, 349, 'MYR'), at(518, 349, '1,105.00'),
  at(279, 331, 'TOTAL MYR AMOUNT(include SST)'), at(518, 332, total),
]

describe('booking confirmation', () => {
  it('reads the job sheet details, and ignores labels that have no value', () => {
    const doc = parseDocument(booking()) as BookingDoc
    expect(doc.fields).toEqual({
      bookingNo: 'SNKO000000000001', description: 'TEST GOODS', vessel: 'DEMO VESSEL / 100E', etdPol: '2030-01-11', etaPod: '2030-01-18',
      pol: 'PORT KLANG (WEST), MALAYSIA', pod: 'QINGDAO, CHINA', volume: "20'x2",
    })
    expect(doc.missing).toContain('Container closing')
  })

  it('reads the closing time, or reports text it cannot turn into a date', () => {
    expect((parseDocument(booking('2030-01-09 17:00')) as BookingDoc).fields.closing).toBe('2030-01-09T17:00')
    expect((parseDocument(booking('TBA')) as BookingDoc).missing.join()).toContain('"TBA"')
  })
})

describe('carrier invoice', () => {
  it('reads every charge with SST, and nothing from the totals', () => {
    const doc = parseDocument(invoice()) as InvoiceDoc
    expect(doc).toMatchObject({ invoiceNo: 'P000000000001', date: '2030-01-05', blNo: 'SNKO000000000001', containers: ['ABCU1234567', 'ABCU7654321'], totalMatches: true })
    expect(doc.fields).toMatchObject({ vessel: 'DEMO VESSEL / 100E', etdPol: '2030-01-11', pol: 'PORT KLANG, MALAYSIA', pod: 'QINGDAO, CHINA' })
    expect(doc.lines.map((l) => [l.currency, l.foreign, l.myr])).toEqual([['USD', 20, 85.13], ['MYR', null, 1060], ['MYR', null, 45]])
  })

  it('says so when the lines do not add up to the printed total', () => {
    expect((parseDocument(invoice('1,200.00')) as InvoiceDoc).totalMatches).toBe(false)
  })
})

it('rejects scans and unknown layouts', () => {
  expect(() => parseDocument([])).toThrow('no readable text')
  expect(() => parseDocument([at(1, 1, 'Something else')])).toThrow('not recognised')
})

it('suggests costing lines from the right sheet, and flags guesses', () => {
  const code = (type: 'sea_export' | 'sea_export_local', name: string) => {
    const s = suggestCharge(type, name)
    return [CHARGES[type].find((c) => c.id === s.chargeId)?.code, s.sure]
  }
  expect(code('sea_export', "SPECIAL BUNKER SURCHARGE(20')")).toEqual(['SE-00007', true])
  expect(code('sea_export_local', "SPECIAL BUNKER SURCHARGE(20')")).toEqual(['SE-00003', true])
  expect(code('sea_export', "Seal Fee Surcharge(20')")).toEqual(['SE-00006', true])
  expect(code('sea_export', 'AFR SURCHARGE(AFS)')).toEqual(['SE-00020', false])
  expect(code('sea_export_local', 'AFR SURCHARGE(AFS)')).toEqual([undefined, false])
})

it('has unique charge ids in every sheet', () => {
  for (const rows of Object.values(CHARGES)) expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length)
})
