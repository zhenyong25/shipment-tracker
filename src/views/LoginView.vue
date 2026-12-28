<script setup lang="ts">
import { LogIn } from '@lucide/vue'
import { defineAsyncComponent, ref } from 'vue'
import BrandMark from '../components/BrandMark.vue'
import { useSessionStore } from '../stores/session'

const ShipmentGlobe = defineAsyncComponent(() => import('../components/ShipmentGlobe.vue'))
const session = useSessionStore()
const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

async function signIn() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await session.signIn(email.value, password.value)
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="home sign-in">
  <div class="globe"><ShipmentGlobe /></div>
  <form class="login" @submit.prevent="signIn">
    <BrandMark />
    <h1>Sign in</h1>
    <label>Email <input v-model="email" type="email" autocomplete="username" required /></label>
    <label>Password <input v-model="password" type="password" autocomplete="current-password" required /></label>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <button class="btn primary" :disabled="busy"><LogIn />{{ busy ? 'Signing in…' : 'Sign in' }}</button>
    <p class="muted">No account, or forgot your password? Ask the person who manages this app.</p>
  </form>
  </div>
</template>
