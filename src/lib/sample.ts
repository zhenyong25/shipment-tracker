import { STAGES, stageIndex, toDateString, type Shipment, type Status } from './shipment'

const DAY = 86_400_000

type Row = [ref: string, customer: string, from: string, to: string, carrier: string, etaInDays: number, status: Status]

const ROWS: Row[] = [
  ['SAMPLE-001', 'Harbour Coffee', 'Singapore', 'Kuala Lumpur', 'DHL', 2, 'in_transit'],
  ['SAMPLE-002', 'Northwind Parts', 'Shenzhen', 'Singapore', 'FedEx', -3, 'customs'],
  ['SAMPLE-003', 'Lim & Sons', 'Penang', 'Johor Bahru', 'J&T Express', 0, 'out_for_delivery'],
  ['SAMPLE-004', 'Orchid Health', 'Tokyo', 'Bangkok', 'UPS', 6, 'booked'],
  ['SAMPLE-005', 'Atlas Furniture', 'Ho Chi Minh City', 'Sydney', 'Maersk', -1, 'in_transit'],
  ['SAMPLE-006', 'Harbour Coffee', 'Jakarta', 'Singapore', 'DHL', -5, 'delivered'],
]

export function sampleShipments(now = new Date()): Shipment[] {
  return ROWS.map(([reference, customer, origin, destination, carrier, etaInDays, status]) => {
    const reached = STAGES.slice(0, stageIndex(status) + 1)
    return {
      id: crypto.randomUUID(),
      reference,
      customer,
      origin,
      destination,
      carrier,
      trackingNumber: '',
      eta: toDateString(new Date(now.getTime() + etaInDays * DAY)),
      events: reached.map((stage, i) => ({
        id: crypto.randomUUID(),
        status: stage.id,
        at: new Date(now.getTime() - (reached.length - i) * DAY).toISOString(),
        location: i < 2 ? origin : i > 3 ? destination : '',
        note: '',
      })),
    }
  })
}
