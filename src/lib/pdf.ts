import type { TextItem } from './pdfText'

/** Opens a PDF in the browser. The extra files let it show scans and Chinese text. */
export async function openPdf(file: Blob) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/',
  })
}

/** Reads a PDF's text. */
export async function readPdf(file: Blob): Promise<TextItem[]> {
  const task = await openPdf(file)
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
