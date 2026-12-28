<script setup lang="ts">
import { ArrowDownToLine, ArrowUpFromLine, Check, ListFilter, Plus, Search, SearchX, Truck, X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '../components/EmptyState.vue'
import JobTable from '../components/JobTable.vue'
import StepPipeline from '../components/StepPipeline.vue'
import UndoBar from '../components/UndoBar.vue'
import { useOneClick } from '../lib/oneClick'
import { matches, nextStep, toDateString } from '../lib/job'
import { kindOf, KINDS, pickKind, STEPS_OF, typesOf, type JobKind } from '../lib/jobKinds'
import { JOB_TYPES } from '../lib/jobTypes'
import { useJobStore } from '../stores/jobs'

const store = useJobStore()
const route = useRoute()
const router = useRouter()

// Filters live in the address, so a filtered list can be bookmarked.
const queryParam = (key: string) =>
  computed({
    get: () => String(route.query[key] ?? ''),
    set: (value) => router.replace({ query: { ...route.query, [key]: value || undefined } }),
  })
const search = queryParam('q')
const type = queryParam('type')
const next = queryParam('next')

const LAST = 'shipment-tracker:jobs-shown'
const LOOK = {
  import: { label: 'Imports', icon: ArrowDownToLine }, export: { label: 'Exports', icon: ArrowUpFromLine }, other: { label: 'Transport and warehouse', icon: Truck },
}
const kind = computed(() => pickKind({ show: String(route.query.show), type: type.value, next: next.value }, localStorage.getItem(LAST), store.jobs))
watch(kind, (k) => localStorage.setItem(LAST, k), { immediate: true })
const ofKind = (k: JobKind) => store.sorted.filter((j) => kindOf(j) === k)
const kinds = computed(() => KINDS.map((k) => ({ id: k, ...LOOK[k], count: ofKind(k).length })).filter((k) => k.id !== 'other' || k.count || kind.value === k.id))
/** The other filters belong to one kind, so only the search is kept. */
const show = (k: JobKind) => router.replace({ query: { q: search.value || undefined, show: k } })

const inKind = computed(() => ofKind(kind.value))
const results = computed(() =>
  inKind.value.filter(
    (j) =>
      matches(j, search.value) &&
      (!type.value || j.type === type.value) &&
      (!next.value || (next.value === 'completed' ? j.completed : !j.completed && nextStep(j)?.id === next.value)),
  ),
)
/** Jobs waiting at the same step can be ticked together. */
const step = computed(() => STEPS_OF[kind.value].find((s) => s.id === next.value))
const picked = ref<string[]>([])
const chosen = computed(() => results.value.filter((j) => picked.value.includes(j.id)).map((j) => j.id))
watch([next, kind], () => { picked.value = [] })
const { last, run } = useOneClick(store)
async function tickAll() {
  const { id, label } = step.value!
  const date = toDateString(new Date())
  const ids = chosen.value
  await run(ids, { done: `${label} is done for ${ids.length} ${ids.length === 1 ? 'job' : 'jobs'}.`, change: (j) => { j.steps[id] ??= date }, undo: (j) => { if (j.steps[id] === date) delete j.steps[id] } })
  picked.value = []
}
const pickAll = (e: Event) => { picked.value = (e.target as HTMLInputElement).checked ? results.value.map((j) => j.id) : [] }

/** A search may find jobs under another pill. */
const elsewhere = computed(() => (search.value ? kinds.value.filter((k) => k.id !== kind.value).map((k) => ({ ...k, count: ofKind(k.id).filter((j) => matches(j, search.value)).length })).filter((k) => k.count) : []))
</script>

<template>
  <div class="head"><h1>Jobs</h1><RouterLink v-if="store.jobs.length" to="/jobs/new" class="btn"><Plus />New job</RouterLink></div>
  <EmptyState v-if="!store.jobs.length" />
  <template v-else>
    <div class="kinds" role="group" aria-label="Kind of job">
      <button v-for="k in kinds" :key="k.id" type="button" :class="k.id" :aria-pressed="kind === k.id" @click="show(k.id)"><component :is="k.icon" />{{ k.label }} <span>{{ k.count }}</span></button>
    </div>
    <StepPipeline v-if="kind !== 'other'" v-model="next" :kind="kind" :jobs="inKind" />
    <div class="filters">
      <label class="grow">Search <span class="with-icon"><Search /><input v-model="search" type="search" placeholder="Job, booking, BL, container, customer or vessel" /></span></label>
      <label>Type
        <select v-model="type"><option value="">All</option><option v-for="t in typesOf(kind)" :key="t" :value="t">{{ JOB_TYPES[t].label }}</option></select>
      </label>
      <label>Next step
        <select v-model="next"><option value="">All</option><option value="completed">Completed</option>
          <option v-for="s in STEPS_OF[kind]" :key="s.id" :value="s.id">{{ s.label }}</option></select>
      </label>
    </div>
    <div class="results"><p class="muted" role="status"><ListFilter />{{ results.length }} of {{ inKind.length }} shown</p><RouterLink v-if="search || type || next" :to="{ query: { show: kind } }" replace class="btn small"><X />Clear filters</RouterLink></div>
    <p v-if="elsewhere.length" class="notice found">Also found: <button v-for="k in elsewhere" :key="k.id" type="button" class="btn small" @click="show(k.id)"><component :is="k.icon" />{{ k.count }} in {{ k.label }}</button></p>
    <UndoBar :last="last" />
    <div v-if="step && results.length" class="pick-bar">
      <label class="check"><input type="checkbox" :checked="chosen.length === results.length" :indeterminate="chosen.length > 0 && chosen.length < results.length" @change="pickAll" /> {{ chosen.length ? `${chosen.length} chosen` : 'Choose all' }}</label>
      <button type="button" class="btn primary small" :disabled="!chosen.length" @click="tickAll"><Check />{{ step.label }}: done</button>
    </div>
    <JobTable v-if="results.length" v-model:picked="picked" :jobs="results" :picking="!!step" />
    <div v-else class="empty"><span class="tile"><SearchX /></span><template v-if="inKind.length"><h2>No matches</h2><p>Try fewer words, or clear the filters above.</p></template><template v-else><h2>No {{ LOOK[kind].label.toLowerCase() }} yet</h2><p>Upload a document or add a new job to start one.</p></template></div>
  </template>
</template>
