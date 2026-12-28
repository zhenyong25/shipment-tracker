import { describe, expect, it } from 'vitest'
import { CHARGES } from './charges'
import { parseDocument, suggestCharge, type BookingDoc, type InvoiceDoc } from './documents'
import type { TextItem } from './pdfText'

// Made-up documents that follow the layout of the carrier's PDFs.
const at = (x: number, y: number, text: string): TextItem => ({ x, y, text })

const booking = (closing = ''): TextItem[] => [
  at(55, 745, 'Booking Confirmation'),
  at(316, 721, 'B/K Date'), at(373, 721, '2030-01-02'),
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
    expect(doc.date).toBe('2030-01-02')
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

describe('haulier invoice', () => {
  const row = (y: number, name: string, amount: string) => [at(67, y, '0 %'), at(90, y, name), at(372, y, '1.00'), at(426, y, amount), at(503, y + 1, '0.00'), at(556, y, amount)]
  const haulier = (origin: string, dest: string) => [
    at(48, 811, 'DEMO HAULIER SDN. BHD.'), at(263, 704, 'TAX INVOICE'),
    at(383, 682, 'Date'), at(472, 682, ':'), at(477, 682, '10-12-2030'), at(383, 664, 'Invoice No.'), at(472, 664, ':'), at(477, 664, 'H001'),
    at(42, 581, 'VESSEL NAME / VOY'), at(139, 581, ': DEMO VESSEL / 019N'), at(353, 581, 'Origin / Dest'), at(420, 581, `: ${origin} / ${dest}`),
    at(42, 566, 'ETA'), at(139, 566, ': 11-12-2030'), at(353, 566, 'Shipper'), at(420, 566, ':'), at(425, 566, 'DEMO SHIPPER'),
    at(42, 554, 'B/L No.'), at(139, 554, ':'), at(144, 554, 'DEMOBL1'), at(42, 525, 'Commodity'), at(139, 526, ':'), at(144, 525, '1 x 20GP 0 GENERAL CARGO'),
    at(42, 511, 'Container No.'), at(144, 511, 'ABCU1234567 / 20GP'),
    ...row(468, 'DEPOT GATE CHARGES', '60.00'), ...row(456, 'FAF CHARGES', '121.02'), ...row(444, 'HAULAGE CHARGES', '614.00'), ...row(423, 'REBATE HAULAGE CHARGES', '-307.00'),
    at(426, 407, '488.02'), at(556, 407, '488.02'), at(383, 330, 'Total Amount Payable'), at(500, 330, ':'), at(556, 330, '488.02'),
  ]

  it('reads the charges, with the rebate taken off', () => {
    const doc = parseDocument(haulier('MYPKG', 'DEHAM')) as InvoiceDoc
    expect(doc).toMatchObject({ source: 'haulier', supplier: 'DEMO HAULIER SDN. BHD.', direction: 'export', invoiceNo: 'H001', date: '2030-12-10', blNo: 'DEMOBL1', containers: ['ABCU1234567'], totalMatches: true })
    expect(doc.lines.map((l) => l.myr)).toEqual([60, 121.02, 614, -307])
    expect(doc.fields).toMatchObject({ vessel: 'DEMO VESSEL / 019N', etaPol: '2030-12-11', volume: '1 x 20GP', shipper: 'DEMO SHIPPER' })
  })

  it('treats a Malaysian destination as an import', () => {
    const doc = parseDocument(haulier('CNXMN', 'MYPKG')) as InvoiceDoc
    expect(doc.direction).toBe('import')
    expect(doc.fields).toMatchObject({ etaPod: '2030-12-11' })
  })

  it('suggests haulage lines, and flags the fuel charge for checking', () => {
    const pick = (type: 'sea_export' | 'sea_import', name: string) => {
      const s = suggestCharge(type, name, 'haulier')
      return [CHARGES[type].find((c) => c.id === s.chargeId)?.code, s.sure]
    }
    expect(pick('sea_export', 'DEPOT GATE CHARGES')).toEqual(['SE-00032', true])
    expect(pick('sea_export', 'REBATE HAULAGE CHARGES')).toEqual(['SE-00029', true])
    expect(pick('sea_export', 'FAF CHARGES')).toEqual(['SE-00029', false])
    expect(pick('sea_import', 'TRANSPORTATION CHARGES')).toEqual(['SI-00042', true])
  })
})

it('suggests import lines for a forwarding agent', () => {
  const code = (name: string) => CHARGES.sea_import.find((c) => c.id === suggestCharge('sea_import', name, 'agent').chargeId)?.code
  expect(['DOCUMENTATION FEE', 'FORWARDING FEE', 'EDI FEE', 'EFT CHARGES', 'FCL / LCL CHARGES'].map(code)).toEqual(['SI-00013', 'SI-00024', 'SI-00019', 'SI-00020', 'SI-00033'])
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
  expect(suggestCharge('sea_export', 'AFR SURCHARGE(AFS)')).toEqual({ chargeId: '1-SE-00020', sure: true })
  expect(code('sea_export', 'SOMETHING NEW')).toEqual(['SE-00020', false])
  expect(suggestCharge('sea_export_local', 'AFR SURCHARGE(AFS)')).toEqual({ chargeId: '1-SE-00020', sure: true })
  expect(code('sea_export_local', 'SOMETHING NEW')).toEqual([undefined, false])
})

it('has unique charge ids in every sheet', () => {
  for (const rows of Object.values(CHARGES)) expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length)
})
