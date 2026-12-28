<script setup lang="ts">
import { LoaderCircle, LogOut, RefreshCw, UserX, WifiOff } from '@lucide/vue'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import LoginView from '../views/LoginView.vue'
import MoveJobs from './MoveJobs.vue'
import { lookAtAll } from '../lib/liveTracking'
import { useJobStore } from '../stores/jobs'
import { useRecordStore } from '../stores/records'
import { useSessionStore } from '../stores/session'

/** Shows the app only to signed-in staff, and keeps their jobs up to date. */
const route = useRoute()
const session = useSessionStore()
const store = useJobStore()
const records = useRecordStore()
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
    if (access.value === 'staff') {
      await store.refresh()
      lookAtAll()
    }
  } catch (e) {
    if (user === session.userId) error.value = (e as Error).message
  }
}
watch(() => session.userId, (id) => {
  store.clear()
  records.clear()
  if (id) start()
}, { immediate: true })

const refresh = () => {
  if (access.value === 'staff' && session.userId && document.visibilityState === 'visible') store.refresh().then(lookAtAll)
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
  <p v-if="!session.ready" class="muted" role="status"><LoaderCircle class="spin" /> Loading…</p>
  <LoginView v-else-if="!session.userId" />
  <div v-else-if="access === 'none'" class="empty">
    <span class="tile"><UserX /></span>
    <h1>No access yet</h1>
    <p>{{ session.email }} has a login, but isn't on the staff list. Ask the person who manages this app to add you.</p>
    <div class="row"><button type="button" class="btn primary" @click="start"><RefreshCw />Try again</button><button type="button" class="btn" @click="session.signOut()"><LogOut />Sign out</button></div>
  </div>
  <div v-else-if="!store.loaded" class="empty">
    <template v-if="error || store.offline">
      <p class="error" role="alert">{{ error || store.offline }}</p>
      <div class="row"><button type="button" class="btn primary" @click="start"><RefreshCw />Try again</button><button type="button" class="btn" @click="session.signOut()"><LogOut />Sign out</button></div>
    </template>
    <p v-else class="muted" role="status"><LoaderCircle class="spin" /> Loading jobs…</p>
  </div>
  <template v-else>
    <p v-if="store.offline" class="notice warn offline" role="status"><WifiOff /> What you see may be out of date. {{ store.offline }}</p>
    <MoveJobs v-if="!route.meta.immersive" />
    <slot />
  </template>
</template>
