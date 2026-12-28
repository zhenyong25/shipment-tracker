import { expect, it } from 'vitest'
import { CHARGES } from './charges'
import { draftTotal, rateLines, type Draft, type Line } from './outgoing'
import { sstByRate, sstTotal, usualRate } from './sst'

const charge = (label: RegExp) => CHARGES.sea_export.find((c) => label.test(c.label))!

it('starts from the tax codes on the costing sheet', () => {
  expect(usualRate(charge(/^Forwarding Charges/))).toBe(6)
  expect(usualRate(charge(/^Ocean Freight/))).toBe(0)
  expect(usualRate(charge(/^Other Charges/))).toBeUndefined()
  expect(usualRate({ id: 'x', label: 'Handling' })).toBeUndefined()
})
it('never taxes a tax, whatever its code', () => {
  expect(charge(/Sales Tax/).tax).toBe('SR')
  for (const c of [charge(/Sales Tax/), charge(/^Cess/), ...Object.values(CHARGES).flat().filter((x) => /^Customs? Duty/i.test(x.label))]) expect(usualRate(c)).toBe(0)
  expect(usualRate(charge(/^Customs Documentation/))).toBe(6)
})
it('follows what someone chose before', () => {
  const c = charge(/^Ocean Freight/)
  expect(usualRate(c, { [c.id]: 6 })).toBe(6)
  expect(usualRate(charge(/^Forwarding Charges/), { [charge(/^Forwarding Charges/).id]: 0 })).toBe(0)
})
it('charges nothing without an SST number', () => {
  const lines: Line[] = [{ text: 'A', amount: 100, chargeId: charge(/^Forwarding Charges/).id }, { text: 'B', amount: 50, chargeId: charge(/^Other Charges/).id }]
  rateLines(lines, {})
  expect(lines.map((l) => l.rate)).toEqual([0, 0])
  rateLines(lines, { sstNo: 'W10-0000-00000000' })
  expect(lines.map((l) => l.rate)).toEqual([6, undefined])
})
it('rounds each line, and adds up', () => {
  const lines = [{ text: 'A', amount: 10.1, rate: 6 }, { text: 'B', amount: 10.1, rate: 6 }, { text: 'C', amount: 100, rate: 8 }, { text: 'D', amount: 5, rate: 0 }]
  expect(sstTotal(lines)).toBe(9.22)
  expect(sstByRate(lines)).toEqual([{ rate: 6, amount: 20.2, tax: 1.22 }, { rate: 8, amount: 100, tax: 8 }])
  expect(draftTotal({ lines } as Draft)).toBe(134.42)
})
