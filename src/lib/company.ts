import { ref } from 'vue'
import { isShared } from '../config'
import { explain } from './database'
import type { TaxParty } from './einvoice'
import type { SstRates } from './sst'
import { supabase } from './supabase'

/** What is printed on the documents we send. Typed in the app, because this code is public. */
export interface Company {
  name: string; details: string; payment: string
  /** Service tax registration. Without it no SST is charged. */
  sstNo?: string
  sstRates?: SstRates
  /** For e-invoices. */
  tax?: TaxParty; msic?: string
}
const KEY = 'shipment-tracker:letterhead'
const EMPTY: Company = { name: 'RAF International Forwarding (M) Sdn Bhd', details: '', payment: '' }

export const company = ref<Company>({ ...EMPTY })
/** False when the letterhead is only kept in this browser, because the shared database has no place for it yet. */
export const companyShared = ref(isShared)

const missing = (code?: string) => code === '42P01' || code === 'PGRST205'
const local = (): Company => {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return { ...EMPTY }
  }
}

export async function loadCompany() {
  if (!isShared) return void (company.value = local())
  const { data, error } = await supabase().from('settings').select('data').eq('id', 'company').maybeSingle()
  if (error && !missing(error.code)) throw explain(error)
  companyShared.value = !error
  company.value = data ? { ...EMPTY, ...(data.data as Partial<Company>) } : local()
}

/** Changes only what is given. Someone else may have changed the rest. */
export async function saveCompany(change: Partial<Company>) {
  await loadCompany()
  const next = { ...company.value, ...change }
  if (isShared) {
    const { error } = await supabase().from('settings').upsert({ id: 'company', data: next })
    if (error && !missing(error.code)) throw explain(error)
    companyShared.value = !error
  }
  if (!companyShared.value) localStorage.setItem(KEY, JSON.stringify(next))
  company.value = next
}
