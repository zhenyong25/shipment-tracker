import { shallowRef } from 'vue'
import { isShared } from '../config'
import { explain } from './database'
import { INVOICE_KINDS, type InvoiceKind } from './jobTypes'
import { SHIPPING_DOCS, type ShippingDocType } from './shippingDocs'
import { supabase } from './supabase'

export type FileGroup = 'shipment' | 'invoice' | 'sent' | 'other'
export type FileKind = 'booking' | ShippingDocType | `invoice_${InvoiceKind}` | 'quotation' | 'customs' | 'delivery' | 'sent_arrival' | 'sent_si' | 'sent_invoice' | 'other'

export const FILE_GROUPS: Record<FileGroup, { label: string; fills: string }> = {
  shipment: { label: 'Shipment documents', fills: 'Fills in the job sheet' },
  invoice: { label: 'Supplier invoices', fills: 'Fills in the costing sheet' },
  sent: { label: 'Sent by us', fills: 'Kept as a PDF only' },
  other: { label: 'Other files', fills: 'Kept as a PDF only' },
}
export const FILE_KINDS: Record<FileKind, { label: string; group: FileGroup }> = {
  booking: { label: 'Booking', group: 'shipment' },
  bl: { label: SHIPPING_DOCS.bl, group: 'shipment' },
  noa: { label: SHIPPING_DOCS.noa, group: 'shipment' },
  packing_list: { label: SHIPPING_DOCS.packing_list, group: 'shipment' },
  form_e: { label: SHIPPING_DOCS.form_e, group: 'shipment' },
  commercial_invoice: { label: SHIPPING_DOCS.commercial_invoice, group: 'shipment' },
  invoice_carrier: { label: `${INVOICE_KINDS.carrier} invoice`, group: 'invoice' },
  invoice_haulier: { label: `${INVOICE_KINDS.haulier} invoice`, group: 'invoice' },
  invoice_agent: { label: `${INVOICE_KINDS.agent} invoice`, group: 'invoice' },
  sent_arrival: { label: 'Notice of arrival to customer', group: 'sent' },
  sent_si: { label: 'Shipping instruction', group: 'sent' },
  sent_invoice: { label: 'Customer invoice', group: 'sent' },
  quotation: { label: 'Quotation', group: 'other' },
  customs: { label: 'Customs form (K1, K2 or receipt)', group: 'other' },
  delivery: { label: 'Delivery order or gate pass', group: 'other' },
  other: { label: 'Other', group: 'other' },
}

/** A PDF that belongs to a job. The job keeps these details, and the PDF itself is in the file storage under `id`. */
export interface StoredFile {
  id: string
  kind: FileKind
  /** The invoice, booking or BL number, when known. */
  refNo: string
  name: string
  size: number
  /** SHA-256 of the contents, so that the same PDF isn't stored twice in a job. */
  hash: string
  date: string
  /** Who uploaded it. The database fills this in. Missing on PDFs from before it did. */
  by?: string
}

export const MAX_MB = 20
const PDF = 'application/pdf'

/** Why a file can't be used, or empty. Looks at the contents, because a name can say anything. */
export async function pdfProblem(file: File): Promise<string> {
  if (file.size > MAX_MB * 1024 * 1024) return `This file is larger than ${MAX_MB} MB.`
  const start = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer())
  return start.includes('%PDF-') ? '' : 'This is not a PDF.'
}

export async function sha256(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

interface FileStore {
  put(id: string, file: Blob): Promise<void>
  get(id: string): Promise<Blob>
  remove(id: string): Promise<void>
  /** An address that opens this file without a login, for a limited time. */
  link(id: string, seconds: number): Promise<string>
}

const NOT_SET_UP = "File storage isn't set up yet. The person who manages this app has to run supabase/schema.sql in Supabase again."
function explainFile(error: { message: string }): Error {
  if (/bucket not found/i.test(error.message)) return new Error(NOT_SET_UP)
  if (/row-level security/i.test(error.message)) return new Error("Your account isn't allowed to store files.")
  if (/object not found/i.test(error.message)) return new Error('This PDF is no longer in the file storage.')
  return explain(error)
}

const bucket = () => supabase().storage.from('documents')
const path = (id: string) => `${id}.pdf`
const sharedFiles: FileStore = {
  async put(id, file) {
    const { error } = await bucket().upload(path(id), file, { contentType: PDF })
    if (error) throw explainFile(error)
  },
  async get(id) {
    const { data, error } = await bucket().download(path(id))
    if (error) throw explainFile(error)
    return data
  },
  async remove(id) {
    const { error } = await bucket().remove([path(id)])
    if (error) throw explainFile(error)
  },
  async link(id, seconds) {
    const { data, error } = await bucket().createSignedUrl(path(id), seconds)
    if (error) throw explainFile(error)
    return data.signedUrl
  },
}

/** Without a shared database, the PDFs stay in this browser too. */
function inBrowser<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('shipment-files', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('files')
    open.onerror = () => reject(new Error("This browser can't store files."))
    open.onsuccess = () => {
      const tx = open.result.transaction('files', mode)
      const request = work(tx.objectStore('files'))
      tx.oncomplete = () => { open.result.close(); resolve(request.result) }
      tx.onabort = () => { open.result.close(); reject(new Error("The file wasn't stored. This browser may be out of space.")) }
    }
  })
}
export const localFiles: FileStore = {
  put: async (id, file) => { await inBrowser('readwrite', (s) => s.put(file, id)) },
  async get(id) {
    const file = await inBrowser<Blob | undefined>('readonly', (s) => s.get(id))
    if (!file) throw new Error('This PDF is no longer in this browser.')
    return file
  },
  remove: async (id) => { await inBrowser('readwrite', (s) => s.delete(id)) },
  link: async () => { throw new Error('Files in this browser can\'t be shared.') },
}

export const files: FileStore = isShared ? sharedFiles : localFiles

/** Always opened as a PDF, whatever the storage says it is. */
export const asPdf = (file: Blob) => new Blob([file], { type: PDF })

export const saveToDevice = (file: Blob, name: string) => download(asPdf(file), /\.pdf$/i.test(name) ? name : `${name}.pdf`)
export function download(file: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/** The stored file on screen. FileViewer shows it. */
export const viewing = shallowRef<StoredFile>()
