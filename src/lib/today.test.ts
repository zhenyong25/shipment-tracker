import { describe, expect, it } from 'vitest'
import { freeText, freeTimes, urgentContainers } from './freeTime'
import { newJob, type Job } from './job'
import type { JobType } from './jobTypes'
import { findJobs } from './search'
import { todayRows, week } from './today'

const now = new Date(2030, 0, 10, 15)
const box = (no: string, returned?: string) => ({ no, delivery: '', advise: '', place: '', ...(returned && { returned }) })
const job = (jobNo: string, type: JobType, change: Partial<Job> = {}): Job => ({ ...newJob(type, jobNo), ...change })
const ticked = (...steps: string[]) => Object.fromEntries(steps.map((s) => [s, '2030-01-01']))
const IMPORT_DONE = ticked('im_bl', 'im_job_sheet', 'im_noa', 'im_eta', 'im_inv_pkl', 'im_k1', 'im_duty', 'im_transport')

describe('free time', () => {
  const at = (dischargedOn: string, freeDays = 7, returned?: string) => {
    const [f] = freeTimes(job('A', 'sea_import', { freeDays, dischargedOn, containers: [box('TEST1', returned)] }), now)
    return [f!.state, f!.last, freeText(f!)]
  }
  it('counts the day of discharge as the first free day', () => {
    expect(at('2030-01-10', 1)).toEqual(['soon', '2030-01-10', 'Last free day'])
    expect(at('2030-01-10')).toEqual(['ok', '2030-01-16', '7 days left'])
    expect(at('2030-01-06')).toEqual(['soon', '2030-01-12', '3 days left'])
    expect(at('2030-01-03')).toEqual(['over', '2030-01-09', '1 day over free time'])
  })
  it('stops when the empty container is returned', () => {
    expect(at('2030-01-01', 5, '2030-01-05')).toEqual(['returned', '2030-01-05', 'Returned in time'])
    expect(at('2030-01-01', 5, '2030-01-07')).toEqual(['returned', '2030-01-05', 'Returned 2 days late'])
  })
  it('uses the ETA until the discharge date is known, and needs the free days', () => {
    const j = job('A', 'sea_import', { fields: { etaPod: '2030-01-20' }, containers: [box('TEST1')] })
    expect(freeTimes(j, now)).toEqual([])
    j.freeDays = 5
    expect(freeTimes(j, now)[0]).toMatchObject({ last: '2030-01-24', left: 15 })
    expect(freeTimes({ ...j, type: 'sea_export' }, now)).toEqual([])
    expect(urgentContainers({ ...j, dischargedOn: '2030-01-01', completed: true }, now)).toEqual([])
  })
})

describe('today', () => {
  it('has one row per job, with the most urgent reason first', () => {
    const rows = todayRows([
      job('BILL', 'transport', { completed: true }),
      job('ARRIVING', 'sea_import', { fields: { etaPod: '2030-01-17' } }),
      job('FAR', 'sea_import', { fields: { etaPod: '2030-01-18' } }),
      job('SI', 'sea_export', { fields: { etdPol: '2030-01-30', siCutoff: '2030-01-08T12:00' }, steps: ticked('haulier') }),
      job('BOX', 'sea_import', { steps: IMPORT_DONE, freeDays: 5, dischargedOn: '2030-01-01', containers: [box('TEST1'), box('TEST2', '2030-01-03')] }),
    ], now)
    expect(rows.map((r) => [r.job.jobNo, r.tasks[0]!.kind, r.tasks[0]!.text])).toEqual([
      ['BOX', 'free', 'TEST1: 5 days over free time'], ['SI', 'late', 'SI is 2 days late'],
      ['ARRIVING', 'arriving', 'Arrives in 7 days, free days not set'], ['BILL', 'bill', 'Ready to bill'],
    ])
  })
  it('puts the chosen reason first', () => {
    const j = job('A', 'sea_import', { fields: { etaPod: '2030-01-10' }, freeDays: 5 })
    expect(todayRows([j], now)[0]!.tasks.map((t) => t.text)).toEqual(['Notice of arrival is due today', 'K1 is due today', 'Transport is due today', 'Arrives today'])
    expect(todayRows([j], now, 'arriving')[0]!.tasks[0]!.kind).toBe('arriving')
    expect(todayRows([j], now, 'bill')).toEqual([])
  })
  it('does one thing per click, and can take it back', () => {
    const j = job('A', 'sea_import', { steps: IMPORT_DONE, freeDays: 5, dischargedOn: '2030-01-01', containers: [box('TEST1')] })
    const { action } = todayRows([j], now)[0]!.tasks[0]!
    action!.change(j)
    expect(j.containers[0]!.returned).toBeTruthy()
    expect(todayRows([j], now)).toEqual([])
    action!.undo(j)
    expect(j.containers[0]!.returned).toBeUndefined()
  })
  it('shows the coming week', () => {
    const days = week([job('IN', 'sea_import', { fields: { etaPod: '2030-01-11', etdPol: '2030-01-10' } }), job('OUT', 'sea_export', { fields: { etdPol: '2030-01-16T10:00' } })], now)
    expect(days.flatMap((d) => [...d.arrivals, ...d.departures].map((j) => [d.date, j.jobNo]))).toEqual([['2030-01-11', 'IN'], ['2030-01-16', 'OUT']])
  })
})

it('finds a job by its container, BL or job number, and says where', () => {
  const jobs = [job('SI-1', 'sea_import', { fields: { vessel: 'MY TEST SHIP' } }), job('SI-2', 'sea_import', { fields: { mblNo: 'BLX99' }, containers: [box('TEST1234567')] })]
  expect(findJobs(jobs, 'test').map((h) => [h.job.jobNo, h.where])).toEqual([['SI-2', 'Container TEST1234567'], ['SI-1', 'Vessel / voyage: MY TEST SHIP']])
  expect(findJobs(jobs, 'blx')[0]!.where).toBe('MBL no: BLX99')
  expect(findJobs(jobs, '')).toHaveLength(2)
  expect(findJobs(jobs, 'nothing')).toEqual([])
})
