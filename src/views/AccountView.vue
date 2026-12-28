<script setup lang="ts">
import { KeyRound, LogOut } from '@lucide/vue'
import { ref } from 'vue'
import { VERSION } from '../config'
import { useJobStore } from '../stores/jobs'
import { useSessionStore } from '../stores/session'

const session = useSessionStore()
const store = useJobStore()
const current = ref('')
const password = ref('')
const again = ref('')
const error = ref('')
const done = ref(false)
const busy = ref(false)

async function change() {
  if (busy.value) return
  error.value = ''
  done.value = false
  if (password.value !== again.value) {
    error.value = "The new passwords don't match."
    return
  }
  busy.value = true
  try {
    await session.changePassword(current.value, password.value)
    current.value = password.value = again.value = ''
    done.value = true
  } catch (e) {
    error.value = `Not changed. ${(e as Error).message}`
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="head">
    <div><h1>Account</h1><p class="muted">Signed in as {{ session.email }}<small v-if="VERSION">Version {{ VERSION }}</small></p></div>
    <button type="button" class="btn" :disabled="store.pending.length > 0" @click="session.signOut()"><LogOut />Sign out</button>
  </div>
  <form class="login panel" @submit.prevent="change">
    <h2><KeyRound />Change password</h2>
    <input type="hidden" autocomplete="username" :value="session.email" />
    <label>Current password <input v-model="current" type="password" autocomplete="current-password" required /></label>
    <label>New password, at least 10 characters <input v-model="password" type="password" autocomplete="new-password" minlength="10" required /></label>
    <label>New password again <input v-model="again" type="password" autocomplete="new-password" minlength="10" required /></label>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="done" class="notice" role="status">Password changed.</p>
    <button class="btn primary" :disabled="busy">{{ busy ? 'Saving…' : 'Change password' }}</button>
  </form>
</template>
