import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { currentStatus, isDelayed, lastEvent, type Shipment, type ShipmentDetails, type Status } from '../lib/shipment'
import { loadShipments, saveShipments } from '../lib/storage'
import { sampleShipments } from '../lib/sample'

export const useShipmentStore = defineStore('shipments', () => {
  const shipments = ref<Shipment[]>(loadShipments())

  /** Most recently updated first. */
  const sorted = computed(() =>
    [...shipments.value].sort((a, b) => lastEvent(b).at.localeCompare(lastEvent(a).at)),
  )
  const delayed = computed(() => sorted.value.filter((s) => isDelayed(s)))

  const byId = (id: string) => shipments.value.find((s) => s.id === id)
  const countByStatus = (status: Status) => shipments.value.filter((s) => currentStatus(s) === status).length

  /** Saves first, so a failed save leaves what is on screen unchanged. */
  function commit(next: Shipment[]) {
    saveShipments(next)
    shipments.value = next
  }

  function assertUniqueReference(reference: string, exceptId?: string) {
    const key = reference.toLowerCase()
    if (shipments.value.some((s) => s.id !== exceptId && s.reference.toLowerCase() === key)) {
      throw new Error(`Reference ${reference} is already used by another shipment.`)
    }
  }

  function newEvent(status: Status, location: string, note: string) {
    return { id: crypto.randomUUID(), status, at: new Date().toISOString(), location, note }
  }

  function add(details: ShipmentDetails): string {
    assertUniqueReference(details.reference)
    const id = crypto.randomUUID()
    commit([...shipments.value, { ...details, id, events: [newEvent('booked', details.origin, '')] }])
    return id
  }

  function update(id: string, details: ShipmentDetails) {
    assertUniqueReference(details.reference, id)
    commit(shipments.value.map((s) => (s.id === id ? { ...s, ...details } : s)))
  }

  function addEvent(id: string, status: Status, location = '', note = '') {
    const event = newEvent(status, location, note)
    commit(shipments.value.map((s) => (s.id === id ? { ...s, events: [...s.events, event] } : s)))
  }

  function remove(id: string) {
    commit(shipments.value.filter((s) => s.id !== id))
  }

  function loadSample() {
    if (shipments.value.length === 0) commit(sampleShipments())
  }

  return { shipments, sorted, delayed, byId, countByStatus, add, update, addEvent, remove, loadSample }
})
