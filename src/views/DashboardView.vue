<script setup lang="ts">
import { ArrowDownToLine, ArrowUpFromLine, CalendarClock, MoveRight, Navigation, TriangleAlert, type LucideIcon } from '@lucide/vue'
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '../components/EmptyState.vue'
import VoyageBoard from '../components/VoyageBoard.vue'
import { isShared } from '../config'
import type { GlobeVoyage, Inset } from '../lib/globe'
import { WARNING_DAYS } from '../lib/job'
import { loadJobs } from '../lib/storage'
import { shipLook } from '../lib/ships'
import { byUrgency, hasStatus, isOnMap, tripOf, type Status } from '../lib/trips'
import { direction, hasVoyage, isAir, type Direction } from '../lib/voyage'
import { useJobStore } from '../stores/jobs'

// The globe is a big download, so the rest of the page doesn't wait for it.
const ShipmentGlobe = defineAsyncComponent(() => import('../components/ShipmentGlobe.vue'))

const store = useJobStore()
const route = useRoute()
const router = useRouter()

// The choices live in the address, so they survive a reload.
const show = computed(() => (['import', 'export'].includes(String(route.query.show)) ? (route.query.show as Direction) : undefined))
const status = computed(() => (['moving', 'attention', 'waiting'].includes(String(route.query.status)) ? (route.query.status as Status) : undefined))
const choose = (query: { show?: Direction; status?: Status }) => router.replace({ query: { ...route.query, ...query } })

/** Moves on every few minutes, so that ships keep sailing on a screen that stays open. */
const now = ref(new Date())
const clock = window.setInterval(() => (now.value = new Date()), 5 * 60_000)
onBeforeUnmount(() => clearInterval(clock))

const trips = computed(() => store.jobs.filter((j) => !j.completed && hasVoyage(j)).map((j) => tripOf(j, now.value)).sort(byUrgency))
const inDirection = computed(() => trips.value.filter((x) => !show.value || direction(x.job) === show.value))
const shown = computed(() => inDirection.value.filter((x) => hasStatus(x, status.value)))
const count = (d?: Direction) => trips.value.filter((x) => !d || direction(x.job) === d).length
const onlyHere = isShared ? loadJobs().filter((j) => !j.jobNo.startsWith('SAMPLE-')).length : 0

const voyages = computed<GlobeVoyage[]>(() =>
  shown.value.filter(isOnMap).map(({ job, trip, from, to }) => ({
    id: job.id, label: [job.fields.vessel || job.jobNo, trip.text].join(' · '), ship: shipLook(job), from: from!, to: to!, fraction: trip.fraction, direction: direction(job), air: isAir(job),
  })),
)
const selected = ref<string | null>(null)
/** Starts with a shipment that is on its way, so there is something to see. */
watch(() => shown.value.map((x) => x.job.id).sort().join(), () => {
  if (shown.value.some((x) => x.job.id === selected.value)) return
  const onMap = shown.value.filter(isOnMap)
  selected.value = (onMap.find((x) => x.trip.state === 'moving') ?? onMap[0] ?? shown.value[0])?.job.id ?? null
}, { immediate: true })

// What covers the globe: the panel beside it, or on a phone the panel below it.
const narrow = matchMedia('(max-width: 960px)')
const inset = ref<Inset>()
const measure = () => (inset.value = narrow.matches ? { top: 170, right: 0, bottom: 50, left: 0 } : { top: 72, right: 440, bottom: 40, left: 0 })
measure()
narrow.addEventListener('change', measure)
onBeforeUnmount(() => narrow.removeEventListener('change', measure))

const DIRECTIONS: { value?: Direction; label: string; icon?: LucideIcon }[] = [{ label: 'All' }, { value: 'import', label: 'Imports', icon: ArrowDownToLine }, { value: 'export', label: 'Exports', icon: ArrowUpFromLine }]
const STATUSES: { value: Status; label: string; icon: LucideIcon; title?: string }[] = [
  { value: 'moving', label: 'On the way', icon: Navigation },
  { value: 'attention', label: 'Need attention', icon: TriangleAlert, title: `SI or K1 due within ${WARNING_DAYS} days, or late` },
  { value: 'waiting', label: 'Not left yet', icon: CalendarClock },
]
</script>

<template>
  <div class="home">
    <div class="globe"><ShipmentGlobe :voyages="voyages" :selected="selected" :inset="inset" tools @select="selected = $event" /></div>
    <div class="hud">
      <h1>Shipments</h1>
      <div v-if="trips.length" class="stats" role="group" aria-label="Filter by status">
        <button v-for="s in STATUSES" :key="s.value" type="button" :class="s.value" :title="s.title" :aria-pressed="status === s.value" @click="choose({ status: status === s.value ? undefined : s.value })">
          <component :is="s.icon" /><strong>{{ inDirection.filter((x) => hasStatus(x, s.value)).length }}</strong><span>{{ s.label }}</span>
        </button>
      </div>
      <p class="globe-note"><span class="key import">Import</span><span class="key export">Export</span><span>Positions are estimated from ETD and ETA</span></p>
    </div>
    <section class="side" aria-label="Shipments and progress">
      <div class="segments" role="group" aria-label="Imports or exports">
        <button v-for="o in DIRECTIONS" :key="o.label" type="button" :class="o.value" :aria-pressed="show === o.value" @click="choose({ show: o.value })"><component :is="o.icon" v-if="o.icon" />{{ o.label }} <span>{{ count(o.value) }}</span></button>
      </div>
      <RouterLink v-if="onlyHere" to="/jobs" class="side-link">{{ onlyHere }} {{ onlyHere === 1 ? 'job is' : 'jobs are' }} only in this browser. Share {{ onlyHere === 1 ? 'it' : 'them' }} <MoveRight /></RouterLink>
      <VoyageBoard v-model:selected="selected" :trips="shown">
        <template #empty>
          <EmptyState v-if="!store.jobs.length" />
          <div v-else class="empty"><h2>Nothing here</h2><p>No active shipments match.</p>
            <button v-if="show || status" type="button" class="btn" @click="choose({ show: undefined, status: undefined })">Show all shipments</button>
            <RouterLink v-else to="/jobs" class="btn">See all jobs</RouterLink></div>
        </template>
      </VoyageBoard>
    </section>
  </div>
</template>
