export type JobType =
  | 'sea_export' | 'sea_export_local' | 'sea_import' | 'air_export' | 'air_import' | 'transport' | 'warehouse'

export interface FieldDef {
  id: string
  label: string
  type?: 'date' | 'datetime-local' | 'textarea' | 'select'
  options?: string[]
}
export interface FieldGroup { title: string; fields: FieldDef[] }
export interface Step { id: string; label: string }

/** The export process, in order. */
export const EXPORT_STEPS: Step[] = [
  { id: 'quotation', label: 'Quotation' },
  { id: 'booking', label: 'Booking' },
  { id: 'job_sheet', label: 'Open job sheet' },
  { id: 'haulier', label: 'Arrange haulier' },
  { id: 'si', label: 'Prepare SI' },
  { id: 'bl', label: 'Check and confirm BL' },
  { id: 'carrier_invoice', label: 'Carrier invoice received' },
  { id: 'haulier_invoice', label: 'Haulier invoice received' },
  { id: 'bill_customer', label: 'Bill customer' },
]

interface JobTypeDef {
  label: string
  prefix: string
  groups: FieldGroup[]
  /** Empty when the process has not been defined yet; the checklist is used instead. */
  steps: Step[]
  checklist: string[]
  /** Who each document is tracked for. One unnamed party means a plain checklist. */
  parties: string[]
  /** Label of the last container column, or undefined when the sheet has no containers. */
  containerPlace?: string
  usd: boolean
}

const f = (id: string, label: string, type?: FieldDef['type']): FieldDef => ({ id, label, type })

const cargo: FieldGroup = {
  title: 'Cargo',
  fields: [f('shipper', 'Shipper'), f('consignee', 'Consignee'), f('description', 'Description'), f('volume', 'Vol / Size'), f('weight', 'Weight')],
}
const transport: FieldGroup = {
  title: 'Transport',
  fields: [f('transportCompany', 'Company'), f('vehicleNo', 'Vehicle no'), f('driver', 'Driver / contact no'), f('requestNo', 'Request no')],
}
const remark: FieldGroup = { title: 'Remarks', fields: [f('remark', 'Remark', 'textarea')] }

const sea = (forwarder: string): FieldGroup[] => [
  {
    title: 'Job and billing',
    fields: [f('term', 'Term'), f('billTo', 'Bill to'), f('billTo2', 'Bill to (2)'), f('billTo3', 'Bill to (3)'), f('agentDn', 'Agent D/N'), f('invoiceNo', 'Invoice no'), f('dnNo', 'D/N no')],
  },
  {
    title: 'Booking and vessel',
    fields: [
      f('bookingNo', 'Booking no'), f('mblNo', 'MBL no'), f('hblNo', 'HBL no'), f('carrier', 'Carrier'), f('vessel', 'Vessel / voyage'),
      f('pol', 'POL (port of loading)'), f('pod', 'POD (port of discharge)'), f('etaPol', 'ETA POL', 'date'), f('etdPol', 'ETD POL', 'date'), f('etaPod', 'ETA POD', 'date'),
      f('closing', 'Container closing', 'datetime-local'), f('siCutoff', 'SI / document cut-off', 'datetime-local'),
      f('freightTerm', 'Freight term'), f('fwdgAgent', forwarder), f('scn', 'SCN / P.code'),
    ],
  },
  cargo, transport, remark,
]

const air: FieldGroup[] = [
  {
    title: 'Job and billing',
    fields: [
      { id: 'term', label: 'Term', type: 'select', options: ['Ex-Work', 'FOB', 'CIF', 'FWDG'] },
      f('billTo', 'Bill to'), f('invoiceNo', 'Invoice no'), f('billTo2', 'Bill to (2)'), f('invoiceNo2', 'Invoice no (2)'), f('agentDn', 'Agent D/N'),
    ],
  },
  {
    title: 'Flight',
    fields: [
      f('mblNo', 'MAWB no'), f('hblNo', 'HAWB no'), f('vessel', 'Flight no'), f('carrier', 'Carrier'), f('fwdgAgent', 'Forwarder'), f('pol', 'POL'), f('pod', 'POD'),
      f('etdPol', 'ETD POL', 'date'), f('etaPod', 'ETA POD', 'date'), f('k2Date', 'K2 date', 'date'), f('tcCode', 'TC code'), f('unNo', 'UN no'),
    ],
  },
  cargo,
  { ...transport, fields: [...transport.fields, f('transferDate', 'Transfer date', 'date'), f('cargoDelivery', 'Cargo delivery')] },
  remark,
]

const basic: FieldGroup[] = [
  { title: 'Job and billing', fields: [f('billTo', 'Bill to'), f('invoiceNo', 'Invoice no'), f('description', 'Description'), f('pol', 'From'), f('pod', 'To')] },
  transport, remark,
]

const seaExport = {
  groups: sea('Fwdg agent'), steps: EXPORT_STEPS, parties: [''], containerPlace: 'Port',
  checklist: ['Booking release', 'INV + PKL', 'Shipping instruction', 'Draft HBL', 'Draft MBL', 'HBL/MBL confirmed', 'Duty payment', 'Pre-alert', 'Courier BL', 'K2', 'ROT - CMO', 'Fumigate', 'Fumigation cert', 'Insurance'],
}
const airDocs = { groups: air, checklist: ['NOA', 'INV/PKL', 'BL', 'Form E / CO', 'LOA / LOI'], parties: ['Consignee', 'Forwarder', 'Carrier'], usd: true }

export const JOB_TYPES: Record<JobType, JobTypeDef> = {
  sea_export: { label: 'Sea export', prefix: 'SE', usd: true, ...seaExport },
  sea_export_local: { label: 'Sea export (East Malaysia and Labuan)', prefix: 'SL', usd: false, ...seaExport },
  sea_import: {
    label: 'Sea import', prefix: 'SI', usd: true, groups: sea('Forwarder'), steps: [], parties: ['Consignee', 'Forwarder'], containerPlace: 'Depot',
    checklist: ['INV + PKL', 'BL original / telex', 'Form E', 'NOA', 'LOI', 'DK1', 'K1 confirmed', 'Tax invoice fwdg', 'Duty payment', 'Manifest', 'EDO', 'ROT', 'Gatepass / unstuff', 'Loading'],
  },
  air_export: { label: 'Air export', prefix: 'AE', steps: EXPORT_STEPS, ...airDocs },
  air_import: { label: 'Air import', prefix: 'AI', steps: [], ...airDocs },
  transport: { label: 'Transport', prefix: 'TP', groups: basic, steps: [], checklist: [], parties: [''], usd: true },
  warehouse: { label: 'Warehouse', prefix: 'WH', groups: basic, steps: [], checklist: [], parties: [''], usd: true },
}
export const JOB_TYPE_IDS = Object.keys(JOB_TYPES) as JobType[]

export const fieldLabel = (type: JobType, id: string) =>
  JOB_TYPES[type].groups.flatMap((g) => g.fields).find((x) => x.id === id)?.label ?? id
