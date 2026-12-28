import { ref } from 'vue'
import { defineStore } from 'pinia'
import { explain } from '../lib/database'
import { supabase } from '../lib/supabase'

/** Who is signed in. Only used when there is a shared database. */
export const useSessionStore = defineStore('session', () => {
  const userId = ref('')
  const email = ref('')
  /** As on the staff list. */
  const name = ref('')
  /** False until the app knows whether someone is still signed in from last time. */
  const ready = ref(false)

  supabase().auth.onAuthStateChange((_event, session) => {
    userId.value = session?.user.id ?? ''
    email.value = session?.user.email ?? ''
    if (!session) name.value = ''
    ready.value = true
  })

  async function signIn(address: string, password: string) {
    const { error } = await supabase().auth.signInWithPassword({ email: address.trim(), password })
    if (error?.code === 'invalid_credentials') throw new Error('Wrong email or password.')
    if (error?.status === 429) throw new Error('Too many tries. Wait a few minutes, then try again.')
    if (error) throw explain(error)
  }

  /** Signs out on this device only. */
  const signOut = () => supabase().auth.signOut({ scope: 'local' })

  async function changePassword(current: string, password: string) {
    // Signing in again proves it's the owner, and not someone at an unlocked computer.
    const { error: wrong } = await supabase().auth.signInWithPassword({ email: email.value, password: current })
    if (wrong) throw wrong.code === 'invalid_credentials' ? new Error('Your current password is wrong.') : explain(wrong)
    const { error } = await supabase().auth.updateUser({ password })
    if (error) throw explain(error)
  }

  /** The person's name on the staff list, or undefined if they aren't on it. */
  async function staffName(): Promise<string | undefined> {
    const { data, error } = await supabase().from('staff').select('name').eq('user_id', userId.value).maybeSingle()
    if (error) throw explain(error)
    name.value = data?.name ?? ''
    return data?.name
  }

  /** Everyone who can use the app. */
  async function staff(): Promise<{ user_id: string; name: string }[]> {
    const { data, error } = await supabase().from('staff').select('user_id, name').order('name')
    if (error) throw explain(error)
    return data
  }

  return { name, staff, userId, email, ready, signIn, signOut, changePassword, staffName }
})
