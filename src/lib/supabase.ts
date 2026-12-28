import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_KEY, SUPABASE_URL } from '../config'

let client: SupabaseClient | undefined
/** One connection for the whole app. Requests give up after 20 seconds instead of hanging. */
export const supabase = () =>
  (client ??= createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(20_000) }) },
  }))
