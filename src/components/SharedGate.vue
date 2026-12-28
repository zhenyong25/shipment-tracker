<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import LoginView from '../views/LoginView.vue'
import MoveJobs from './MoveJobs.vue'
import { useJobStore } from '../stores/jobs'
import { useSessionStore } from '../stores/session'

/** Shows the app only to signed-in staff, and keeps their jobs up to date. */
const session = useSessionStore()
const store = useJobStore()
const access = ref<'checking' | 'staff' | 'none'>('checking')
const error = ref('')
const REFRESH_MS = 30_000

async function start() {
  const user = session.userId
  access.value = 'checking'
  error.value = ''
  try {
    const name = await session.staffName()
    if (user !== session.userId) return
    access.value = name === undefined ? 'none' : 'staff'
    if (access.value === 'staff') await store.refresh()
  } catch (e) {
    if (user === session.userId) error.value = (e as Error).message
  }
}
watch(() => session.userId, (id) => {
  store.clear()
  if (id) start()
}, { immediate: true })

const refresh = () => {
  if (access.value === 'staff' && session.userId && document.visibilityState === 'visible') store.refresh()
}
const warnUnsaved = (e: BeforeUnloadEvent) => {
  if (store.pending.length) e.preventDefault()
}
let timer = 0
onMounted(() => {
  timer = window.setInterval(refresh, REFRESH_MS)
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('online', refresh)
  window.addEventListener('beforeunload', warnUnsaved)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', refresh)
  window.removeEventListener('online', refresh)
  window.removeEventListener('beforeunload', warnUnsaved)
})
</script>

<template>
  <p v-if="!session.ready" class="muted" role="status">Loading…</p>
  <LoginView v-else-if="!session.userId" />
  <div v-else-if="access === 'none'" class="empty">
    <h1>No access yet</h1>
    <p>{{ session.email }} has a login, but isn't on the staff list. Ask the person who manages this app to add you.</p>
    <div class="row"><button type="button" class="btn primary" @click="start">Try again</button><button type="button" class="btn" @click="session.signOut()">Sign out</button></div>
  </div>
  <div v-else-if="!store.loaded" class="empty">
    <template v-if="error || store.offline">
      <p class="error" role="alert">{{ error || store.offline }}</p>
      <div class="row"><button type="button" class="btn primary" @click="start">Try again</button><button type="button" class="btn" @click="session.signOut()">Sign out</button></div>
    </template>
    <p v-else class="muted" role="status">Loading jobs…</p>
  </div>
  <template v-else>
    <p v-if="store.offline" class="notice warn" role="status">What you see may be out of date. {{ store.offline }}</p>
    <MoveJobs />
    <slot />
  </template>
</template>
