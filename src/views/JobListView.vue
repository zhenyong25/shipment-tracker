<script setup lang="ts">
import { ListFilter, Plus, Search, SearchX, X } from '@lucide/vue'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '../components/EmptyState.vue'
import JobTable from '../components/JobTable.vue'
import StepPipeline from '../components/StepPipeline.vue'
import { matches, nextStep } from '../lib/job'
import { EXPORT_STEPS, IMPORT_STEPS, JOB_TYPE_IDS, JOB_TYPES } from '../lib/jobTypes'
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

const results = computed(() =>
  store.sorted.filter(
    (j) =>
      matches(j, search.value) &&
      (!type.value || j.type === type.value) &&
      (!next.value || (next.value === 'completed' ? j.completed : !j.completed && nextStep(j)?.id === next.value)),
  ),
)
</script>

<template>
  <div class="head"><h1>Jobs</h1><RouterLink v-if="store.jobs.length" to="/jobs/new" class="btn"><Plus />New job</RouterLink></div>
  <EmptyState v-if="!store.jobs.length" />
  <template v-else>
    <StepPipeline v-model="next" />
    <div class="filters">
      <label class="grow">Search <span class="with-icon"><Search /><input v-model="search" type="search" placeholder="Job, booking, BL, container, customer or vessel" /></span></label>
      <label>Type
        <select v-model="type"><option value="">All</option><option v-for="t in JOB_TYPE_IDS" :key="t" :value="t">{{ JOB_TYPES[t].label }}</option></select>
      </label>
      <label>Next step
        <select v-model="next"><option value="">All</option><option value="completed">Completed</option>
          <optgroup label="Export"><option v-for="s in EXPORT_STEPS" :key="s.id" :value="s.id">{{ s.label }}</option></optgroup>
          <optgroup label="Import"><option v-for="s in IMPORT_STEPS" :key="s.id" :value="s.id">{{ s.label }}</option></optgroup></select>
      </label>
    </div>
    <div class="results"><p class="muted" role="status"><ListFilter />{{ results.length }} of {{ store.jobs.length }} shown</p><RouterLink v-if="search || type || next" to="/jobs" class="btn small"><X />Clear filters</RouterLink></div>
    <JobTable v-if="results.length" :jobs="results" />
    <div v-else class="empty"><span class="tile"><SearchX /></span><h2>No matches</h2><p>Try fewer words, or clear the filters above.</p></div>
  </template>
</template>
