import type { Shipment } from './shipment'

/**
 * Shipments are kept in this browser only. To share them between people,
 * replace these two functions with calls to an API.
 */
const KEY = 'shipment-tracker:v1'

export function loadShipments(): Shipment[] {
  const raw = localStorage.getItem(KEY)
  if (!raw) return []
  try {
    const data = JSON.parse(raw)
    if (Array.isArray(data)) return data
  } catch {
    // Handled below.
  }
  // Keep unreadable data aside, so that the next save doesn't destroy it.
  localStorage.setItem(`${KEY}:unreadable`, raw)
  return []
}

export function saveShipments(shipments: Shipment[]): void {
  localStorage.setItem(KEY, JSON.stringify(shipments))
}
