<script setup lang="ts">
import { Check, CheckCircle2, Circle, Eye, FileClock, EyeOff, Info, KeyRound, LoaderCircle, LogOut, UsersRound } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { VERSION } from '../config'
import { fileSize } from '../lib/files'
import { initials } from '../lib/initials'
import { useJobStore } from '../stores/jobs'
import { useSessionStore } from '../stores/session'

const session = useSessionStore()
const store = useJobStore()

const people = ref<{ user_id: string; name: string }[]>()
const peopleError = ref('')
onMounted(async () => {
  try {
    people.value = await session.staff()
  } catch (e) {
    peopleError.value = (e as Error).message
  }
})
const pdfs = computed(() => store.jobs.flatMap((j) => j.files ?? []))

const MIN = 10
const current = ref('')
const password = ref('')
const again = ref('')
const visible = ref(false)
const error = ref('')
const done = ref(false)
const busy = ref(false)
const rules = computed(() => [
  { text: `At least ${MIN} characters`, met: password.value.length >= MIN },
  { text: 'Different from the current one', met: !!password.value && password.value !== current.value },
  { text: 'Both new passwords match', met: !!password.value && password.value === again.value },
])

async function change() {
  if (busy.value) return
  error.value = ''
  done.value = false
  if (rules.value.some((r) => !r.met)) {
    error.value = 'The new password needs everything on the list above.'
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
  <section class="profile">
    <span class="avatar huge" aria-hidden="true">{{ initials(session.name || session.email) }}</span>
    <div class="grow"><h1>{{ session.name || 'Account' }}</h1><p>{{ session.email }}</p></div>
    <button type="button" class="btn" :disabled="store.pending.length > 0" @click="session.signOut()"><LogOut />Sign out</button>
  </section>

  <div class="account">
    <form class="panel" @submit.prevent="change">
      <h2><KeyRound />Change password</h2>
      <input type="hidden" autocomplete="username" :value="session.email" />
      <label>Current password <input v-model="current" :type="visible ? 'text' : 'password'" autocomplete="current-password" required /></label>
      <label>New password
        <span class="with-icon secret"><input v-model="password" :type="visible ? 'text' : 'password'" autocomplete="new-password" required aria-describedby="password-rules" style="padding-left: 12px" />
          <button type="button" class="icon-btn" :aria-label="visible ? 'Hide passwords' : 'Show passwords'" :title="visible ? 'Hide passwords' : 'Show passwords'" @click="visible = !visible"><component :is="visible ? EyeOff : Eye" /></button></span>
      </label>
      <label>New password again <input v-model="again" :type="visible ? 'text' : 'password'" autocomplete="new-password" required /></label>
      <ul id="password-rules" class="rules"><li v-for="r in rules" :key="r.text" :class="{ met: r.met }"><component :is="r.met ? CheckCircle2 : Circle" />{{ r.text }}</li></ul>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="done" class="notice" role="status"><Check /> Password changed. Use it the next time you sign in.</p>
      <button class="btn primary" :disabled="busy"><LoaderCircle v-if="busy" class="spin" />{{ busy ? 'Saving…' : 'Change password' }}</button>
    </form>

    <div class="side-by">
      <section class="panel">
        <h2><UsersRound />People with access</h2>
        <p class="muted">They can all see, change and delete every job. The history keeps who did what.</p>
        <RouterLink to="/history" class="btn small"><FileClock />See the history</RouterLink>
        <p v-if="peopleError" class="error" role="alert">{{ peopleError }}</p>
        <p v-else-if="!people" class="muted" role="status"><LoaderCircle class="spin" /> Loading…</p>
        <ul v-else class="people"><li v-for="p in people" :key="p.user_id"><span class="avatar" aria-hidden="true">{{ initials(p.name) }}</span><strong>{{ p.name }}</strong><span v-if="p.user_id === session.userId" class="badge">You</span></li></ul>
      </section>
      <section class="panel">
        <h2><Info />This app</h2>
        <dl class="about">
          <div><dt>Jobs</dt><dd>{{ store.jobs.length }}</dd></div>
          <div><dt>PDFs kept</dt><dd>{{ pdfs.length }}<template v-if="pdfs.length">, {{ fileSize(pdfs.reduce((n, f) => n + f.size, 0)) }}</template></dd></div>
          <div v-if="VERSION"><dt>Version</dt><dd>{{ VERSION }}</dd></div>
        </dl>
      </section>
    </div>
  </div>
</template>
