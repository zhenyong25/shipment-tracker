import { describe, expect, it } from 'vitest'
import { addFile, removeFile } from '../stores/jobs'
import { FILE_KINDS, fileSize, MAX_MB, pdfProblem, sha256, type StoredFile } from './files'
import { newJob } from './job'

const stored = (id: string, hash: string): StoredFile => ({ id, hash, kind: 'other', refNo: '', name: `${id}.pdf`, size: 1, date: '2026-12-28' })

describe('stored files', () => {
  it('only takes PDFs, whatever the name says', async () => {
    expect(await pdfProblem(new File(['%PDF-1.7 …'], 'a.pdf'))).toBe('')
    expect(await pdfProblem(new File(['<html>'], 'a.pdf'))).toBe('This is not a PDF.')
    const big = new File(['%PDF-'], 'big.pdf')
    Object.defineProperty(big, 'size', { value: MAX_MB * 1024 * 1024 + 1 })
    expect(await pdfProblem(big)).toMatch(/larger than/)
  })

  it('tells files apart by their contents', async () => {
    const [a, same, b] = await Promise.all([new File(['x'], '1'), new File(['x'], '2'), new File(['y'], '1')].map(sha256))
    expect(a).toBe(same)
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })

  it('lists the same PDF once in a job, and can take it off again', () => {
    const job = newJob('sea_import', 'SI-1')
    addFile(job, stored('a', 'h1'))
    addFile(job, stored('b', 'h1'))
    addFile(job, stored('c', 'h2'))
    addFile(job, stored('c', 'h2'))
    expect(job.files!.map((f) => f.id)).toEqual(['a', 'c'])
    removeFile(job, 'a')
    expect(job.files!.map((f) => f.id)).toEqual(['c'])
  })

  it('shows sizes that people can read', () => {
    expect([fileSize(10), fileSize(204_800), fileSize(5_300_000)]).toEqual(['1 KB', '200 KB', '5.1 MB'])
    expect(FILE_KINDS.invoice_haulier.group).toBe('invoice')
  })
})
