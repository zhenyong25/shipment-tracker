import { shallowRef } from 'vue'

/** Files dropped on any page, waiting for the upload page to read them. */
export const dropped = shallowRef<File[]>([])

const isEmail = (file: File) => /\.eml$/i.test(file.name) || file.type === 'message/rfc822'
const isOutlook = (file: File) => /\.msg$/i.test(file.name)

export interface Unpacked { files: File[]; problems: string[] }
/** Replaces each saved email with the PDFs attached to it. Anything else is passed on as it is. */
export async function unpackEmails(chosen: File[]): Promise<Unpacked> {
  const files: File[] = []
  const problems: string[] = []
  for (const file of chosen) {
    if (isOutlook(file)) problems.push(`${file.name}: The app can't open Outlook .msg files. Drag the attachments out of the email instead, or save it as .eml.`)
    else if (!isEmail(file)) files.push(file)
    else {
      try {
        const { default: PostalMime } = await import('postal-mime')
        const { attachments } = await PostalMime.parse(await file.arrayBuffer(), { attachmentEncoding: 'arraybuffer' })
        const pdfs = attachments.filter((a) => a.mimeType === 'application/pdf' || /\.pdf$/i.test(a.filename ?? ''))
        if (!pdfs.length) problems.push(`${file.name}: This email has no PDF attached.`)
        files.push(...pdfs.map((a, i) => new File([a.content as ArrayBuffer], a.filename || `attachment-${i + 1}.pdf`, { type: 'application/pdf' })))
      } catch {
        problems.push(`${file.name}: This email can't be read.`)
      }
    }
  }
  return { files, problems }
}
