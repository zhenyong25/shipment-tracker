import { ref } from 'vue'
import { isShared } from '../config'
import { explain } from './database'
import { supabase } from './supabase'

/** What is printed on the documents we send. Typed in the app, because this code is public. */
export interface Company { name: string; details: string; payment: string }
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

export async function saveCompany(next: Company) {
  if (isShared) {
    const { error } = await supabase().from('settings').upsert({ id: 'company', data: next })
    if (error && !missing(error.code)) throw explain(error)
    companyShared.value = !error
  }
  if (!companyShared.value) localStorage.setItem(KEY, JSON.stringify(next))
  company.value = next
}
