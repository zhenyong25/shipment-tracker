import { ask } from './confirm'
import { creditWarning } from './customers'
import { useJobStore } from '../stores/jobs'
import { useRecordStore } from '../stores/records'

/** Asks before a new job for a customer over their limit. True when it may go on. */
export async function creditCheck(name: string): Promise<boolean> {
  const records = useRecordStore()
  if (!records.loaded) await records.refresh()
  // Without the customers there are no limits to check, and a job shouldn't wait for that.
  const warning = creditWarning(name, useJobStore().jobs, records.list('customer'))
  return !warning || ask(`${name.trim()} is over the credit limit`, warning, 'Open the job anyway')
}
