<script setup lang="ts">
import PlaceName from './PlaceName.vue'
import { ArrowRight, Check, ChevronDown, CircleHelp, Clock, ExternalLink, MapPinOff, Plane, Ship, TriangleAlert } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { customer, formatDate } from '../lib/job'
import { TYPE_ICONS } from '../lib/icons'
import { direction, isAir } from '../lib/voyage'
import { isOnMap, type Trip } from '../lib/trips'

const props = defineProps<{ trips: Trip[] }>()
const selected = defineModel<string | null>('selected', { required: true })
const FIRST = 30

const all = ref(false)
const list = ref<HTMLElement>()
const shown = computed(() => (all.value ? props.trips : props.trips.filter((x, i) => i < FIRST || x.job.id === selected.value)))
/** Scrolls only the list, and never the page. */
watch([selected, () => props.trips.length], async () => {
  await nextTick()
  const box = list.value
  const row = box?.querySelector<HTMLElement>(`[data-id="${selected.value}"]`)
  if (!box || !row || box.scrollHeight <= box.clientHeight) return
  box.scrollTo({ top: row.offsetTop - box.offsetTop - 8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}, { immediate: true })

const missing = (x: Trip) => {
  const unknown = [!x.from && (x.job.fields.pol || 'the POL (not filled in)'), !x.to && (x.job.fields.pod || 'the POD (not filled in)')].filter(Boolean)
  return unknown.length ? `Not on the map, because it doesn't know ${unknown.join(' and ')}.` : ''
}
</script>

<template>
  <div ref="list" class="trips">
    <slot v-if="!trips.length" name="empty" />
    <ul>
      <li v-for="x in shown" :key="x.job.id" :data-id="x.job.id" class="trip" :class="[direction(x.job), { open: x.job.id === selected }]">
        <button type="button" class="trip-head" :aria-expanded="x.job.id === selected" @click="selected = selected === x.job.id ? null : x.job.id">
          <span class="tile"><component :is="TYPE_ICONS[x.job.type]" /></span>
          <span class="trip-text">
            <strong><PlaceName :place="x.job.fields.pol" :air="isAir(x.job)" :name="x.from?.name ?? (x.job.fields.pol || '?')" /> <ArrowRight aria-label="to" /> <PlaceName :place="x.job.fields.pod" :air="isAir(x.job)" :name="x.to?.name ?? (x.job.fields.pod || '?')" /></strong>
            <span class="trip-sub">{{ direction(x.job) === 'import' ? 'Import' : 'Export' }} {{ x.job.jobNo }}<template v-if="customer(x.job)"> · {{ customer(x.job) }}</template></span>
          </span>
          <ChevronDown class="chevron" />
          <span class="trip-line" aria-hidden="true"><i :style="{ width: `${x.trip.fraction * 100}%` }"></i><component :is="isAir(x.job) ? Plane : Ship" :style="{ left: `${x.trip.fraction * 100}%` }" /></span>
          <span class="trip-when"><span><Clock v-if="x.trip.state !== 'unknown'" /><CircleHelp v-else />{{ x.trip.text }}</span>
            <span v-if="x.late" class="badge late"><TriangleAlert />{{ x.late }}</span>
            <span v-else-if="x.steps.length">{{ x.done }} of {{ x.steps.length }} steps</span></span>
        </button>
        <div v-if="x.job.id === selected" class="trip-more">
          <dl>
            <div><dt>ETD</dt><dd>{{ formatDate(x.job.fields.etdPol) }}</dd></div>
            <div><dt>ETA</dt><dd>{{ formatDate(x.job.fields.etaPod) }}</dd></div>
            <div class="wide"><dt>{{ isAir(x.job) ? 'Flight' : 'Vessel' }}</dt><dd>{{ x.job.fields.vessel || 'Not set' }}</dd></div>
          </dl>
          <p v-if="!isOnMap(x) && missing(x)" class="muted hint"><MapPinOff />{{ missing(x) }}</p>
          <ol class="track">
            <li v-for="s in x.steps" :key="s.id" :class="{ done: x.job.steps[s.id], next: s.id === x.next?.id }">
              <span class="track-dot"><Check v-if="x.job.steps[s.id]" /></span>
              <span>{{ s.label }}</span><small>{{ x.job.steps[s.id] ? formatDate(x.job.steps[s.id]) : s.id === x.next?.id ? 'Next' : '' }}</small>
            </li>
          </ol>
          <RouterLink :to="`/jobs/${x.job.id}`" class="btn primary"><ExternalLink />Open job</RouterLink>
        </div>
      </li>
    </ul>
    <button v-if="!all && trips.length > shown.length" type="button" class="btn" @click="all = true">Show all {{ trips.length }}</button>
  </div>
</template>
