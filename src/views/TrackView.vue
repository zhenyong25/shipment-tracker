<script setup lang="ts">
import { ArrowRight, Check, Container, FileText, LoaderCircle, Plane, RefreshCw, SearchX, Ship } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import BrandMark from '../components/BrandMark.vue'
import PlaceName from '../components/PlaceName.vue'
import { formatDate, toDateString, type Job } from '../lib/job'
import { isImport } from '../lib/jobTypes'
import { fetchTracking, milestones, type PublicJob } from '../lib/tracking'
import { hasVoyage, isAir, voyage } from '../lib/voyage'

/** What a customer sees. There is no login, so nothing here may come from anywhere but `fetchTracking`. */
const props = defineProps<{ token: string }>()
const job = ref<PublicJob>()
const state = ref<'loading' | 'found' | 'none' | 'error'>('loading')
const now = ref(new Date())

async function load() {
  try {
    const found = await fetchTracking(props.token)
    job.value = found
    state.value = found ? 'found' : 'none'
    now.value = new Date()
  } catch {
    if (!job.value) state.value = 'error'
  }
}
const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load() }, 5 * 60_000)
// Search engines have no business with a customer's link.
const robots = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' })
onMounted(() => { document.head.append(robots); load() })
onBeforeUnmount(() => { clearInterval(timer); robots.remove() })

const asJob = computed(() => job.value as unknown as Job)
const trip = computed(() => voyage(asJob.value, now.value))
const air = computed(() => isAir(asJob.value))
const list = computed(() => milestones(job.value!, toDateString(now.value)))
const headline = computed(() => {
  const { completed, fields, type } = job.value!
  if (completed) return 'Completed'
  if (!hasVoyage(asJob.value)) return 'In progress'
  const to = fields.pod || 'its destination'
  return { waiting: 'Getting ready to leave', moving: `On the way to ${to}`, due: trip.value.text === 'ETA is today' ? `Due at ${to} today` : isImport(type) ? `Arrived at ${to}` : `Due at ${to}`, unknown: 'In progress' }[trip.value.state]
})
const facts = computed(() => {
  const f = job.value!.fields
  return [[air.value ? 'Flight' : 'Vessel', f.vessel], [air.value ? 'MAWB' : 'BL number', f.mblNo], [air.value ? 'HAWB' : 'House BL', f.hblNo], ['Booking', f.bookingNo], ['Size', f.volume]].filter(([, v]) => v)
})
</script>

<template>
  <div class="follow">
    <header><BrandMark /></header>
    <p v-if="state === 'loading'" class="muted" role="status"><LoaderCircle class="spin" /> Loading your shipment…</p>
    <div v-else-if="state === 'none'" class="empty"><span class="tile"><SearchX /></span><h1>This link doesn't work</h1><p>It may be incomplete, or it was stopped. Ask your forwarder for a new one.</p></div>
    <div v-else-if="state === 'error'" class="empty"><h1>Can't load your shipment</h1><p>Check your internet connection, then try again.</p><button type="button" class="btn primary" @click="load"><RefreshCw />Try again</button></div>
    <template v-else-if="job">
      <section class="follow-hero">
        <p>Shipment {{ job.jobNo }}</p>
        <h1>{{ headline }}</h1>
        <template v-if="hasVoyage(asJob)">
          <div class="follow-line" role="img" :aria-label="trip.text"><i :style="{ width: `${(job.completed ? 1 : trip.fraction) * 100}%` }"></i><component :is="air ? Plane : Ship" :style="{ left: `${(job.completed ? 1 : trip.fraction) * 100}%` }" /></div>
          <div class="follow-ends">
            <div><strong><PlaceName :place="job.fields.pol" :air="air" :name="job.fields.pol || 'Origin'" /></strong><span>ETD {{ job.fields.etdPol ? formatDate(job.fields.etdPol.slice(0, 10)) : 'not known yet' }}</span></div>
            <ArrowRight aria-hidden="true" />
            <div><strong><PlaceName :place="job.fields.pod" :air="air" :name="job.fields.pod || 'Destination'" /></strong><span>ETA {{ job.fields.etaPod ? formatDate(job.fields.etaPod.slice(0, 10)) : 'not known yet' }}</span></div>
          </div>
          <small>Dates can change. The position is estimated from them.</small>
        </template>
      </section>
      <div class="follow-grid">
        <section v-if="hasVoyage(asJob)" class="panel"><h2>Progress</h2>
          <ol class="follow-steps"><li v-for="m in list" :key="m.label" :class="{ done: m.done }"><span><Check v-if="m.done" /></span><strong>{{ m.label }}</strong><small>{{ m.date ? `${m.done ? '' : 'Expected '}${formatDate(m.date)}` : '' }}</small></li></ol>
        </section>
        <div>
          <section v-if="facts.length || job.containers.length" class="panel"><h2>Shipment</h2>
            <dl class="follow-facts"><div v-for="[k, v] in facts" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></div></dl>
            <ul v-if="job.containers.length" class="follow-boxes"><li v-for="c in job.containers" :key="c"><Container />{{ c }}</li></ul>
          </section>
          <section v-if="job.files.length" class="panel"><h2>Documents</h2>
            <ul class="follow-files"><li v-for="f in job.files" :key="f.url"><a :href="f.url" target="_blank" rel="noopener noreferrer"><FileText />{{ f.label }}</a></li></ul>
          </section>
          <section v-if="job.company.details" class="panel"><h2>Questions?</h2><p class="follow-contact"><strong>{{ job.company.name }}</strong>{{ `\n${job.company.details}` }}</p></section>
        </div>
      </div>
    </template>
  </div>
</template>
