import { CHARGES } from './charges'
import { newJob, toDateString, type Job } from './job'
import { JOB_TYPES, type JobType } from './jobTypes'

/** Made-up jobs, for looking around. */
export function sampleJobs(now = new Date()): Job[] {
  const day = (n: number) => {
    const d = new Date(now)
    d.setDate(d.getDate() + n)
    return toDateString(d)
  }
  const make = (type: JobType, no: string, stepsDone: number, fields: Record<string, string>): Job => ({
    ...newJob(type, no, now),
    fields,
    steps: Object.fromEntries(JOB_TYPES[type].steps.slice(0, stepsDone).map((s) => [s.id, day(-1)])),
  })
  const billed = make('sea_export', 'SAMPLE-01', 8, {
    billTo: 'Harbour Timber Sdn Bhd', bookingNo: 'DEMO0001', vessel: 'EVER SAMPLE / 101E', pol: 'Port Klang', pod: 'Busan', etdPol: day(-6), etaPod: day(2), volume: "40'x1",
  })
  const freight = CHARGES.sea_export.find((c) => /^Ocean Freight/.test(c.label))!.id
  const haulage = CHARGES.sea_export.find((c) => c.label === 'Haulage Charges')!.id
  billed.charges = { [freight]: { cost: 1450, amount: 1700 }, [haulage]: { cost: 620, amount: 750 } }
  return [
    billed,
    make('sea_export', 'SAMPLE-02', 3, { billTo: 'Northwind Rubber', bookingNo: 'DEMO0002', vessel: 'SAMPLE STAR / 22N', pol: 'Port Klang', pod: 'Shanghai', etdPol: day(2), etaPod: day(9) }),
    make('air_export', 'SAMPLE-03', 5, { billTo: 'Orchid Health', vessel: 'XX 123', pol: 'KUL', pod: 'NRT', etdPol: day(5), etaPod: day(6) }),
    { ...make('sea_import', 'SAMPLE-04', 4, { billTo: 'Atlas Furniture', vessel: 'SAMPLE PEARL / 7S', pol: 'Ningbo', pod: 'Port Klang', etdPol: day(-4), etaPod: day(4) }), docs: { 'Consignee: INV + PKL': day(-1), 'Consignee: NOA': day(-1) } },
  ]
}
