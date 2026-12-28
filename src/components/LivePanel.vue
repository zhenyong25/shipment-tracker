<script setup lang="ts">
import { LoaderCircle, Radio, RefreshCw, Satellite, TriangleAlert } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { ask } from '../lib/confirm'
import { formatDate, type Job } from '../lib/job'
import { liveNumbers, type LiveNumber } from '../lib/live'
import { checkLiveState, follow, lastChecked, liveState, lookAgain } from '../lib/liveTracking'

const props = defineProps<{ job: Job; save: (change: (job: Job) => void) => void }>()
const numbers = computed(() => liveNumbers(props.job))
const live = computed(() => props.job.live)
const chosen = ref(0)
const busy = ref(false)
const error = ref('')
const checked = ref(lastChecked(props.job))
onMounted(checkLiveState)

async function run(what: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await what()
    checked.value = lastChecked(props.job)
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
async function begin(n: LiveNumber) {
  if (await ask(`Follow ${n.number}?`, 'The number goes to ShipsGo, and following a new shipment uses one of your ShipsGo credits.', 'Follow shipment')) await run(() => follow(props.job, n))
}
async function stop() {
  if (await ask('Stop following?', 'The dates stay as they are. Following it again may use another credit.', 'Stop following')) props.save((j) => { delete j.live })
}
const ago = computed(() => {
  if (!checked.value) return ''
  const hours = Math.floor((Date.now() - checked.value) / 3_600_000)
  return hours < 1 ? 'Checked in the last hour' : `Checked ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
})
</script>

<template>
  <section class="panel live">
    <div class="head"><h2><Satellite />Live tracking</h2>
      <div v-if="live" class="row"><button type="button" class="btn small" :disabled="busy || liveState !== 'on'" @click="run(() => lookAgain(job))"><component :is="busy ? LoaderCircle : RefreshCw" :class="{ spin: busy }" />Check now</button><button type="button" class="btn small" :disabled="busy" @click="stop">Stop</button></div></div>
    <template v-if="live">
      <dl class="live-facts">
        <div><dt>Following</dt><dd>{{ live.number }}</dd></div>
        <div v-if="live.vessel"><dt>{{ live.mode === 'air' ? 'Flight' : 'Ship' }}</dt><dd>{{ live.vessel }}</dd></div>
        <div v-if="live.etd"><dt>{{ live.departed ? 'Left' : 'Leaves' }}</dt><dd>{{ formatDate(live.etd) }}</dd></div>
        <div v-if="live.eta"><dt>{{ live.arrived ? 'Arrived' : 'Arrives' }}</dt><dd>{{ formatDate(live.eta) }}</dd></div>
        <div v-if="live.last"><dt>Last event</dt><dd>{{ live.last.text }}<small>{{ [live.last.place, formatDate(live.last.on)].filter(Boolean).join(', ') }}</small></dd></div>
      </dl>
      <p v-if="live.moved" class="notice warn"><TriangleAlert /> The carrier moved the ETA from {{ formatDate(live.moved.from) }} to {{ formatDate(live.moved.to) }}. Seen on {{ formatDate(live.moved.on) }}.</p>
      <p v-if="!live.last && !live.eta" class="muted">ShipsGo is still collecting the details. That can take a while for a new shipment.</p>
      <p class="muted">{{ liveState === 'off' ? 'Not checked now: live tracking is switched off.' : `${ago ? `${ago}. ` : ''}Checked every 6 hours while someone has the app open.` }}</p>
    </template>
    <p v-else-if="liveState === 'unknown'" class="muted" role="status"><LoaderCircle class="spin" /> One moment…</p>
    <p v-else-if="liveState === 'off'" class="muted">Not switched on yet. It needs a ShipsGo key in Cloudflare. The README says how.</p>
    <p v-else-if="!numbers.length" class="muted">Enter the {{ job.type.startsWith('air') ? 'MAWB number' : 'MBL, booking or a container number' }} first. The ETD and ETA then follow the carrier.</p>
    <template v-else>
      <p class="muted">Follow the shipment at the carrier. The ETD and ETA then change by themselves.</p>
      <div class="row after"><label class="live-pick">Number <select v-model="chosen"><option v-for="(n, i) in numbers" :key="n.number" :value="i">{{ n.label }} {{ n.number }}</option></select></label>
        <button type="button" class="btn" :disabled="busy" @click="begin(numbers[chosen] ?? numbers[0]!)"><component :is="busy ? LoaderCircle : Radio" :class="{ spin: busy }" />Follow shipment</button></div>
    </template>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </section>
</template>
