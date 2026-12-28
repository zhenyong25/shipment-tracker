import { expect, it } from 'vitest'
import { newJob, type Job } from './job'
import { canShareFile, milestones, newToken, publicJob } from './tracking'

const file = (id: string, until: string) => ({ id, label: id, url: `https://example.com/${id}`, until })
const job: Job = {
  ...newJob('sea_import', 'SI-1'),
  fields: { vessel: 'TEST', pol: 'Qingdao', pod: 'Port Klang', etdPol: '2030-01-01', etaPod: '2030-01-09', billTo: 'SECRET customer', consignee: 'SECRET', invoiceValue: 'SECRET', remark: 'SECRET', invoiceNo: 'SECRET' },
  steps: { im_noa: '2030-01-03', im_agent_invoice: 'SECRET', im_bill_customer: 'SECRET' },
  charges: { x: { cost: 12345 } }, containers: [{ no: 'TEST1', seal: 'SECRET', delivery: 'SECRET', advise: 'SECRET', place: '' }],
  invoices: [{ invoiceNo: 'SECRET', date: '2030-01-01', fileName: 'SECRET', lines: [] }],
  share: { token: 'SECRET', since: '', files: [file('new', '2030-02-01T00:00:00Z'), file('old', '2030-01-01T00:00:00Z')] },
}

it('shows a customer nothing but the route, dates, containers, progress and chosen documents', () => {
  const seen = publicJob(job, new Date('2030-01-05T00:00:00Z'))
  expect(JSON.stringify(seen)).not.toMatch(/SECRET|12345/)
  expect(seen.containers).toEqual(['TEST1'])
  expect(seen.files.map((f) => f.label)).toEqual(['new'])
  expect(seen.steps).toEqual({ im_noa: '2030-01-03' })
})
it('tells the progress in order', () => {
  expect(milestones(publicJob(job), '2030-01-05').filter((m) => m.done).map((m) => m.label)).toEqual(['Left origin', 'Arrival notice received'])
  expect(milestones(publicJob({ ...job, completed: true }), '2030-01-05').every((m) => m.done)).toBe(true)
})
it('never offers supplier invoices', () => {
  const f = (kind: 'invoice_carrier' | 'bl') => canShareFile({ id: '', kind, refNo: '', name: '', size: 0, hash: '', date: '' })
  expect([f('invoice_carrier'), f('bl')]).toEqual([false, true])
})
it('makes links that can\'t be guessed', () => {
  expect(newToken()).toMatch(/^[\w-]{32}$/)
  expect(newToken()).not.toBe(newToken())
})
