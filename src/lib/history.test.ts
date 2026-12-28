import { expect, it } from 'vitest'
import { headline, linesOf, type Difference, type HistoryEntry } from './history'

const entry = (changes: Difference[], more: Partial<HistoryEntry> = {}): HistoryEntry =>
  ({ id: 1, at: '2030-01-01T00:00:00Z', user_id: 'a', user_name: 'Ann', about: 'job', action: 'changed', job_id: 'j', job_no: 'SI-1', job_type: 'sea_import', changes, ...more })
const said = (...changes: Difference[]) => linesOf(entry(changes)).map((l) => (l.detail ? `${l.text}: ${l.detail}` : l.text))
const file = (id: string, kind: string) => ({ id, kind, refNo: 'X1', name: `${id}.pdf`, size: 1, hash: id, date: '' })

it('names boxes, ticks and prices', () => {
  expect(said({ path: ['fields', 'etaPod'], from: '2030-01-01', to: '2030-01-03' })).toEqual(['ETA POD: 1 Jan 2030 → 3 Jan 2030'])
  expect(said({ path: ['fields', 'vessel'], from: 'A' })).toEqual(['Vessel / voyage: A → empty'])
  expect(said({ path: ['steps', 'im_k1'], to: '2030-01-03' }, { path: ['steps', 'im_eta'], from: '2030-01-03' })).toEqual(['Unticked “Update ETA”', 'Ticked “Prepare K1”: 3 Jan 2030'])
  expect(said({ path: ['charges', '2-SE-00029'], from: { cost: 5 }, to: { cost: 5, amount: 100 } })[0]).toMatch(/selling price: 100\.00$/)
})
it('tells uploads from deletions, and deletions first', () => {
  expect(said({ path: ['files'], from: [file('a', 'bl')], to: [file('b', 'noa'), file('c', 'sent_invoice')] }))
    .toEqual(['Deleted the PDF of Bill of lading X1: a.pdf', 'Uploaded Notice of arrival X1: b.pdf', 'Made Customer invoice X1: c.pdf'])
})
it('shows an item that changed as one line', () => {
  const inv = { invoiceNo: 'I1', date: '', fileName: '', lines: [] }
  expect(said({ path: ['invoices'], from: [inv], to: [{ ...inv, paidOn: '2030-02-01' }] })).toEqual(['Marked invoice I1 as paid: 1 Feb 2030'])
  expect(said({ path: ['containers'], from: [{ no: 'C1', seal: '' }], to: [{ no: 'C1', seal: 'S9' }] })).toEqual(['Container C1, seal: S9'])
})
it('copes with anything it does not know', () => {
  expect(said({ path: ['newThing'], to: { a: 1 } })).toEqual(['newThing: {"a":1}'])
  expect(linesOf(entry([{ path: ['payment'], from: 'Bank 1', to: 'Bank 2' }], { about: 'company', job_type: null }))[0]).toMatchObject({ text: 'Payment details', detail: 'Bank 1 → Bank 2' })
  expect(headline(entry([], { action: 'deleted' }))).toBe('deleted the job')
})
