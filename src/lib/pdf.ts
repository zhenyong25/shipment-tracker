import type { TextItem } from './documents'

/** Reads a PDF's text in the browser. The file is not sent anywhere. */
export async function readPdf(file: File): Promise<TextItem[]> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  try {
    const doc = await task.promise
    const items: TextItem[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const { items: found } = await (await doc.getPage(n)).getTextContent()
      for (const i of found) {
        // Later pages are placed below earlier ones, so their rows never mix.
        if ('str' in i && i.str.trim()) items.push({ x: i.transform[4], y: i.transform[5] - (n - 1) * 10_000, text: i.str.trim() })
      }
    }
    return items
  } catch {
    throw new Error('This file could not be opened as a PDF. It may be damaged or password-protected.')
  } finally {
    await task.destroy()
  }
}
