import {
  Anchor, BadgeCheck, BellRing, Box, CalendarClock, ClipboardList, Container, FileCheck2, FilePen, FileSpreadsheet, FileText, Files, Landmark,
  MessageSquareText, Package, Plane, PlaneLanding, PlaneTakeoff, Receipt, ReceiptText, Ship, Stamp, Truck, Warehouse, type LucideIcon,
} from '@lucide/vue'
import type { JobType } from './jobTypes'

export const TYPE_ICONS: Record<JobType, LucideIcon> = {
  sea_export: Ship, sea_export_local: Anchor, sea_import: Container, air_export: PlaneTakeoff, air_import: PlaneLanding, transport: Truck, warehouse: Warehouse,
}

const STEP_ICONS: Record<string, LucideIcon> = {
  quotation: FileSpreadsheet, booking: CalendarClock, job_sheet: ClipboardList, haulier: Truck, si: FilePen, bl: FileCheck2,
  carrier_invoice: Receipt, haulier_invoice: Receipt, bill_customer: ReceiptText,
  im_bl: FileText, im_job_sheet: ClipboardList, im_noa: BellRing, im_eta: CalendarClock, im_inv_pkl: Files, im_k1: Stamp, im_duty: Landmark,
  im_transport: Truck, im_agent_invoice: Receipt, im_transport_invoice: Receipt, im_bill_customer: ReceiptText,
}
export const stepIcon = (id: string) => STEP_ICONS[id] ?? BadgeCheck

const GROUP_ICONS: Record<string, LucideIcon> = {
  'Job and billing': ReceiptText, 'Booking and vessel': Ship, Flight: Plane, Cargo: Package, 'Customs (K1)': Stamp, Transport: Truck, Remarks: MessageSquareText,
}
export const groupIcon = (title: string) => GROUP_ICONS[title] ?? Box
