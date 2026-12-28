/** The stages, in order. Edit this list to match your process. */
export const STAGES = [
  { id: 'booked', label: 'Booked' },
  { id: 'picked_up', label: 'Picked up' },
  { id: 'in_transit', label: 'In transit' },
  { id: 'customs', label: 'Customs' },
  { id: 'out_for_delivery', label: 'Out for delivery' },
  { id: 'delivered', label: 'Delivered' },
] as const

export type Status = (typeof STAGES)[number]['id']

export interface ShipmentEvent {
  id: string
  status: Status
  at: string // ISO timestamp
  location: string
  note: string
}

export interface ShipmentDetails {
  reference: string
  customer: string
  origin: string
  destination: string
  carrier: string
  trackingNumber: string
  eta: string // YYYY-MM-DD, or '' when unknown
}

export interface Shipment extends ShipmentDetails {
  id: string
  /** Oldest first, never empty. The last one is the current status. */
  events: ShipmentEvent[]
}

export const stageLabel = (status: Status) => STAGES.find((s) => s.id === status)!.label
export const stageIndex = (status: Status) => STAGES.findIndex((s) => s.id === status)
export const lastEvent = (s: Shipment) => s.events[s.events.length - 1]!
export const currentStatus = (s: Shipment) => lastEvent(s).status

export function nextStage(status: Status): Status | undefined {
  return STAGES[stageIndex(status) + 1]?.id
}

export function toDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Late means the ETA day has fully passed and the shipment is not delivered. */
export function isDelayed(s: Shipment, now = new Date()): boolean {
  return s.eta !== '' && currentStatus(s) !== 'delivered' && s.eta < toDateString(now)
}

export function matches(s: Shipment, query: string): boolean {
  const q = query.trim().toLowerCase()
  return [s.reference, s.customer, s.origin, s.destination, s.carrier, s.trackingNumber].some((v) =>
    v.toLowerCase().includes(q),
  )
}

export function formatDate(date: string): string {
  if (!date) return 'Not set'
  return new Date(`${date}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}
