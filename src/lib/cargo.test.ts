import { describe, expect, it } from 'vitest'
import { cargoToSheet, cargoTotals, containerCounts, lineCbm, workOut } from './cargo'
import { newJob, totals } from './job'

const job = (type: 'air_export' | 'sea_export' = 'air_export') => newJob(type, 'T-1')

describe('cargo', () => {
  it('charges an air shipment by volume when it is light, in half kilos', () => {
    const j = job()
    j.cargo = [{ id: 'a', packages: 10, length: 50, width: 40, height: 30, weight: 80 }] // 0.6 CBM
    expect(lineCbm(j.cargo[0]!)).toBe(0.6)
    expect(cargoTotals(j)).toMatchObject({ packages: 10, cbm: 0.6, weight: 80, volumeWeight: 100, chargeable: 100 })
    j.cargo[0]!.weight = 100.2
    expect(cargoTotals(j).chargeable).toBe(100.5)
    j.cargo[0]!.weight = 100.5
    expect(cargoTotals(j).chargeable).toBe(100.5)
  })
  it('charges LCL by tonne or CBM, whichever is more', () => {
    const j = job('sea_export')
    j.cargo = [{ id: 'a', cbm: 2.5, weight: 1800 }, { id: 'b', weight: 1200 }]
    expect(cargoTotals(j)).toMatchObject({ revenueTons: 3, cbm: 2.5, weight: 3000 })
  })
  it('reads the job sheet while there are no rows, and fills it once there are', () => {
    const j = job('sea_export')
    j.fields = { weight: '12.5 MT', measurement: '28.5 CBM', packages: '1,020 CTNS' }
    expect(cargoTotals(j)).toMatchObject({ weight: 12500, cbm: 28.5, packages: 1020 })
    j.cargo = [{ id: 'a', packages: 4, packing: 'Pallets', weight: 1500 }]
    cargoToSheet(j)
    expect(j.fields).toEqual({ weight: '1,500 KGS', packages: '4 PALLETS', measurement: '28.5 CBM' })
  })
  it('counts containers by size, and says when it does not know', () => {
    const j = job('sea_export')
    expect(containerCounts(j)).toEqual({ all: undefined })
    j.fields.volume = "2 x 40HC, 1 x 20GP"
    expect(containerCounts(j)).toEqual({ all: 3, c20: 1, c40: 2 })
    const c = { no: '', delivery: '', advise: '', place: '' }
    j.containers = [{ ...c, size: '20GP' }, { ...c }]
    expect(containerCounts(j)).toEqual({ all: 2 })
    j.containers[1]!.size = '45HC'
    expect(containerCounts(j)).toEqual({ all: 2, c20: 1, c40: 1 })
  })
})

it('works out the amounts from the price per unit, and follows the cargo', () => {
  const j = job('sea_export')
  const c = { no: '', delivery: '', advise: '', place: '' }
  j.containers = [{ ...c }, { ...c }]
  j.fxRate = 4
  j.charges = { '1-SE-00001': { per: { unit: 'container', plan: 1000, sell: 300, usd: true }, amount: 9 }, '1-SE-00005': { amount: 50 }, '1-SE-00031': { per: { unit: 'wm', sell: 33.33 }, amount: 7 } }
  workOut(j)
  expect(j.charges['1-SE-00001']).toMatchObject({ planned: 2000, amountUsd: 600 })
  expect(j.charges['1-SE-00001']!.amount).toBeUndefined()
  expect(j.charges['1-SE-00031']!.amount).toBeUndefined() // The cargo isn't known yet.
  expect(totals(j)).toMatchObject({ selling: 2450, totalCost: 2000 })
  j.cargo = [{ id: 'a', weight: 1500, cbm: 1 }]
  workOut(j)
  expect(j.charges['1-SE-00031']!.amount).toBe(50)
  j.completed = true
  j.containers.pop()
  workOut(j)
  expect(j.charges['1-SE-00001']!.planned).toBe(2000)
})
