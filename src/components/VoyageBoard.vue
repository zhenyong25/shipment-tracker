<script setup lang="ts">
import { computed, defineAsyncComponent, h, nextTick, ref, watch } from 'vue'
import { customer, dueLabel, formatDate, nextStep, type Job } from '../lib/job'
import { JOB_TYPES } from '../lib/jobTypes'
import { findPlace } from '../lib/ports'
import { direction, isAir, voyage, type Voyage } from '../lib/voyage'
import type { GlobeVoyage } from '../lib/globe'

// The globe is a big download, so the rest of the page doesn't wait for it.
const ShipmentGlobe = defineAsyncComponent({
  loader: () => import('./ShipmentGlobe.vue'),
  errorComponent: { render: () => h('p', { class: 'globe-message' }, "The map didn't load. Reload the page to try again.") },
})

const props = defineProps<{ jobs: Job[] }>()
const FIRST = 12

const ORDER: Record<Voyage['state'], number> = { moving: 0, due: 1, waiting: 2, unknown: 3 }
const items = computed(() =>
  props.jobs
    .map((job) => {
      const place = (key: string) => findPlace(job.fields[key], isAir(job))
      const { steps } = JOB_TYPES[job.type]
      return { job, trip: voyage(job), from: place('pol'), to: place('pod'), steps, done: steps.filter((s) => job.steps[s.id]).length, next: nextStep(job), late: dueLabel(job) }
    })
    .sort((a, b) => Number(!!b.late) - Number(!!a.late) || ORDER[a.trip.state] - ORDER[b.trip.state] || (a.job.fields.etaPod ?? '9').localeCompare(b.job.fields.etaPod ?? '9')),
)
type Item = (typeof items.value)[number]
const isOnMap = (x: Item) => !!x.from && !!x.to && x.from !== x.to

const voyages = computed<GlobeVoyage[]>(() =>
  items.value.filter(isOnMap).map(({ job, trip, from, to }) => ({
    id: job.id, label: `${job.jobNo}: ${from!.name} to ${to!.name}`, from: from!, to: to!, fraction: trip.fraction, direction: direction(job), air: isAir(job),
  })),
)

const selected = ref<string | null>(null)
const list = ref<HTMLElement>()
const all = ref(false)
const shown = computed(() => (all.value ? items.value : items.value.filter((x, i) => i < FIRST || x.job.id === selected.value)))
/** Starts with a shipment that is on its way, so there is something to see. */
watch(() => items.value.map((x) => x.job.id).sort().join(), async () => {
  if (selected.value && items.value.some((x) => x.job.id === selected.value)) return
  const onMap = items.value.filter(isOnMap)
  selected.value = (onMap.find((x) => x.trip.state === 'moving') ?? onMap[0] ?? items.value[0])?.job.id ?? null
  await nextTick()
  reveal(selected.value)
}, { immediate: true })

async function pick(id: string | null) {
  selected.value = id
  await nextTick()
  reveal(id)
}
/** Scrolls only the list, and never the page. */
function reveal(id: string | null) {
  if (!id) return
  const row = list.value?.querySelector<HTMLElement>(`[data-id="${id}"]`)
  if (row && list.value!.scrollHeight > list.value!.clientHeight) list.value!.scrollTo({ top: row.offsetTop - list.value!.offsetTop - 8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
const toggle = (id: string) => pick(selected.value === id ? null : id)
const missing = (x: Item) => {
  const unknown = [!x.from && (x.job.fields.pol || 'the POL (not filled in)'), !x.to && (x.job.fields.pod || 'the POD (not filled in)')].filter(Boolean)
  return unknown.length ? `Not on the map, because it doesn't know ${unknown.join(' and ')}.` : ''
}
</script>

<template>
  <div class="board">
    <div class="globe">
      <ShipmentGlobe :voyages="voyages" :selected="selected" @select="pick" />
      <p class="globe-note"><span class="key import">Import</span><span class="key export">Export</span> Positions are estimated from ETD and ETA, on the usual shipping route.</p>
    </div>
    <div ref="list" class="trips">
      <slot v-if="!items.length" name="empty"><p class="muted">Nothing active here.</p></slot>
      <ul>
        <li v-for="x in shown" :key="x.job.id" :data-id="x.job.id" class="trip" :class="[direction(x.job), { open: x.job.id === selected }]">
          <button type="button" class="trip-head" :aria-expanded="x.job.id === selected" @click="toggle(x.job.id)">
            <span class="trip-top"><strong>{{ x.from?.name ?? (x.job.fields.pol || '?') }} <span aria-label="to">→</span> {{ x.to?.name ?? (x.job.fields.pod || '?') }}</strong>
              <span v-if="x.late" class="badge late">{{ x.late }}</span></span>
            <span class="trip-sub">{{ direction(x.job) === 'import' ? 'Import' : 'Export' }} {{ x.job.jobNo }}<template v-if="customer(x.job)"> · {{ customer(x.job) }}</template></span>
            <span class="trip-bar" aria-hidden="true"><i :style="{ width: `${x.trip.fraction * 100}%` }"></i></span>
            <span class="trip-when"><span>{{ x.trip.text }}</span><span v-if="x.steps.length">{{ x.done }} of {{ x.steps.length }} steps</span></span>
          </button>
          <div v-if="x.job.id === selected" class="trip-more">
            <dl>
              <div><dt>ETD</dt><dd>{{ formatDate(x.job.fields.etdPol) }}</dd></div>
              <div><dt>ETA</dt><dd>{{ formatDate(x.job.fields.etaPod) }}</dd></div>
              <div class="wide"><dt>{{ isAir(x.job) ? 'Flight' : 'Vessel' }}</dt><dd>{{ x.job.fields.vessel || 'Not set' }}</dd></div>
            </dl>
            <p v-if="missing(x)" class="muted">{{ missing(x) }}</p>
            <ol class="track">
              <li v-for="s in x.steps" :key="s.id" :class="{ done: x.job.steps[s.id], next: s.id === x.next?.id }">
                <span>{{ s.label }}</span><small>{{ x.job.steps[s.id] ? formatDate(x.job.steps[s.id]) : s.id === x.next?.id ? 'Next' : '' }}</small>
              </li>
            </ol>
            <RouterLink :to="`/jobs/${x.job.id}`" class="btn primary">Open job</RouterLink>
          </div>
        </li>
      </ul>
      <button v-if="!all && items.length > shown.length" type="button" class="btn" @click="all = true">Show all {{ items.length }}</button>
    </div>
  </div>
</template>
