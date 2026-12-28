import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useShipmentStore } from './shipments'
import { currentStatus, isDelayed, matches, nextStage, type ShipmentDetails } from '../lib/shipment'

const details = (over: Partial<ShipmentDetails> = {}): ShipmentDetails => ({
  reference: 'REF-1', customer: 'Acme', origin: 'Singapore', destination: 'Tokyo',
  carrier: 'DHL', trackingNumber: 'T1', eta: '2026-05-10', ...over,
})

const freshStore = () => {
  setActivePinia(createPinia())
  return useShipmentStore()
}

beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('shipment store', () => {
  it('starts a new shipment as booked and keeps it after a reload', () => {
    const id = freshStore().add(details())
    expect(currentStatus(freshStore().byId(id)!)).toBe('booked')
  })

  it('records each status change in the history', () => {
    const store = freshStore()
    const id = store.add(details())
    store.addEvent(id, 'in_transit', 'Changi', 'On flight')
    expect(store.byId(id)!.events.map((e) => e.status)).toEqual(['booked', 'in_transit'])
    expect(store.countByStatus('booked')).toBe(0)
  })

  it('rejects a duplicate reference but lets a shipment keep its own', () => {
    const store = freshStore()
    const id = store.add(details())
    expect(() => store.add(details({ reference: 'ref-1' }))).toThrow('already used')
    store.update(id, details({ customer: 'New name' }))
    expect(store.byId(id)!.customer).toBe('New name')
    expect(store.byId(id)!.events).toHaveLength(1)
  })

  it('leaves the list unchanged when saving fails', () => {
    const store = freshStore()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    expect(() => store.add(details())).toThrow('full')
    expect(store.shipments).toHaveLength(0)
  })

  it('sets unreadable data aside instead of losing it', () => {
    localStorage.setItem('shipment-tracker:v1', '{broken')
    expect(freshStore().shipments).toEqual([])
    expect(localStorage.getItem('shipment-tracker:v1:unreadable')).toBe('{broken')
  })
})

describe('shipment rules', () => {
  it('is delayed only after the ETA day, and never once delivered', () => {
    const store = freshStore()
    const id = store.add(details())
    expect(isDelayed(store.byId(id)!, new Date(2026, 4, 10, 23, 59))).toBe(false)
    expect(isDelayed(store.byId(id)!, new Date(2026, 4, 11, 0, 1))).toBe(true)
    store.addEvent(id, 'delivered')
    expect(isDelayed(store.byId(id)!, new Date(2026, 4, 11))).toBe(false)
  })

  it('is not delayed without an ETA', () => {
    const store = freshStore()
    expect(isDelayed(store.byId(store.add(details({ eta: '' })))!)).toBe(false)
  })

  it('searches without regard to case, and ends the stages at delivered', () => {
    const store = freshStore()
    const s = store.byId(store.add(details()))!
    expect(matches(s, ' TOKYO ')).toBe(true)
    expect(matches(s, 'Paris')).toBe(false)
    expect(nextStage('delivered')).toBeUndefined()
  })
})
