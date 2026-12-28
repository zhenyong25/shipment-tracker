import { describe, expect, it } from 'vitest'
import { asCsv, asTabs, declarationTable, duties, dutyCharges, fillFromSheet, gaps, permitProblems, type Customs } from './customs'
import { newJob } from './job'
import { todayRows } from './today'

const k1 = (more: Partial<Customs> = {}): Customs => ({ form: 'K1', currency: 'MYR', basis: 'CIF', goods: [{ id: 'a', description: 'Bike', hsCode: '8711.20.92.00', origin: 'China', quantity: 1, value: 5000, duty: 30, excise: 20, tax: 10, permit: 'no' }], ...more })

describe('duty', () => {
  it('puts excise on top of duty, and sales tax on top of both', () => {
    expect(duties(k1())).toMatchObject({ value: 5000, duty: 1500, excise: 1300, tax: 780, toPay: 3580, partial: false })
  })
  it('shares freight and insurance by value, unless the value has them', () => {
    const goods = [{ id: 'a', value: 300, duty: 10, tax: 0 }, { id: 'b', value: 100, duty: 0, tax: 10 }]
    const c = k1({ currency: 'USD', rate: 4, basis: 'FOB', freight: 300, insurance: 100, goods })
    expect(duties(c)).toMatchObject({ value: 2000, duty: 150, tax: 50, partial: false })
    expect(duties({ ...c, basis: 'CIF' }).value).toBe(1600)
    expect(duties({ ...c, rate: undefined }).partial).toBe(true)
  })
  it('has no sales tax on an export', () => {
    expect(duties(k1({ form: 'K2' }))).toMatchObject({ duty: 1500, excise: 0, tax: 0 })
    expect(duties(k1({ form: 'K3' })).toPay).toBe(0)
  })
  it('knows the costing lines', () => {
    expect(dutyCharges('sea_import', duties(k1())).reduce((n, x) => n + x.planned, 0)).toBe(3580)
    expect(dutyCharges('air_import', duties(k1()))).toEqual([{ id: '2-AI-00009', planned: 3580 }])
  })
})

it('starts from the job sheet without replacing anything', () => {
  const j = newJob('sea_import', 'SI-1')
  j.fields = { description: 'Test panels', invoiceValue: 'USD 12,500.50', quantity: '1,020 PCS', originCountry: 'China', hsCode: '85414300', term: 'FOB' }
  fillFromSheet(j)
  expect(j.customs).toMatchObject({ form: 'K1', currency: 'USD', basis: 'FOB', goods: [{ description: 'Test panels', value: 12500.5, quantity: 1020, unit: 'PCS', origin: 'China' }] })
  j.customs!.goods[0]!.value = 9
  fillFromSheet(j)
  expect(j.customs!.goods).toHaveLength(1)
  expect(j.customs!.goods[0]!.value).toBe(9)
  expect(gaps(j)).toEqual(['Customs exchange rate for USD', 'Freight', 'Insurance', 'Test panels: all 10 digits of the HS code, duty rate, sales tax rate, whether it needs a permit'])
})

it('flags permits until customs releases the goods', () => {
  const j = newJob('sea_import', 'SI-1')
  const now = new Date(2030, 0, 1)
  j.fields.etaPod = '2030-01-05'
  j.customs = k1()
  expect(gaps(j)).toEqual([])
  Object.assign(j.customs.goods[0]!, { permit: 'yes', agency: 'SIRIM' })
  expect(permitProblems(j)).toEqual(['SIRIM permit for Bike is missing'])
  expect(todayRows([j], now)[0]!.tasks.map((t) => t.text)).toContain('SIRIM permit for Bike is missing')
  Object.assign(j.customs.goods[0]!, { permitNo: 'P1', permitUntil: '2030-01-04' })
  expect(permitProblems(j)).toEqual(['SIRIM permit for Bike runs out before the ETA'])
  j.customs.releasedOn = '2030-01-04'
  expect(permitProblems(j)).toEqual([])
})

it('gives rows to paste, that never run as a formula', () => {
  const j = newJob('sea_import', 'SI-1')
  j.customs = k1()
  j.customs.goods[0]!.description = '=1+1, "x"\nnext'
  const rows = declarationTable(j)
  expect(asTabs(rows).split('\n').at(-1)!.split('\t').slice(0, 4)).toEqual(['1', '8711.20.92.00', '=1+1, "x" next', 'China'])
  expect(asCsv(rows)).toContain('"\'=1+1, ""x""\nnext"')
})
