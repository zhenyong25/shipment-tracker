import { applyDocDates, docId, type useJobStore } from '../stores/jobs'
import { parseDocument, type ParsedDoc } from './documents'
import { files, type StoredFile } from './files'
import type { Job } from './job'
import { readPdf } from './pdf'

const read = async (file: StoredFile): Promise<ParsedDoc> => parseDocument(await readPdf(await files.get(file.id)))

/** The dates of a job's documents that were read before the app kept them. They are on the stored PDFs. */
async function missingDates(job: Job, readFile: typeof read) {
  const dates = new Map<string, string>()
  let bookingDate: string | undefined
  for (const file of job.files ?? []) {
    const wanted = job.received?.find((d) => d.docDate === undefined && d.type === file.kind && (d.refNo === file.refNo || d.fileName === file.name))
    const booking = job.bookingDate === undefined && file.kind === 'booking' && file.name === job.bookingFile
    if (!wanted && !booking) continue
    try {
      const doc = await readFile(file)
      if (wanted && doc.kind === 'shipping' && docId({ type: doc.docType, refNo: doc.refNo }) === docId(wanted)) dates.set(docId(wanted), doc.date)
      if (booking && doc.kind === 'booking') bookingDate = doc.date
    } catch {
      // Can't be opened now. The dates stay as they are, and the next visit tries again.
    }
  }
  return { dates, bookingDate }
}

/** Gives older jobs the dates of their documents, quietly. Jobs that are already right aren't touched. */
export async function fixOldDates(store: ReturnType<typeof useJobStore>, readFile = read) {
  for (const { id } of [...store.jobs]) {
    const job = store.byId(id)
    if (!job) continue
    const { dates, bookingDate } = await missingDates(job, readFile)
    const latest = store.byId(id)
    if (!latest) continue
    const before = JSON.stringify(latest)
    const trial: Job = JSON.parse(before)
    applyDocDates(trial, dates, bookingDate)
    if (JSON.stringify(trial) === before) continue
    await store.update(id, (j) => applyDocDates(j, dates, bookingDate)).catch(() => {})
  }
}
