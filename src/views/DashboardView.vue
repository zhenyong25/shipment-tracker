<script setup lang="ts">
import { computed } from 'vue'
import EmptyState from '../components/EmptyState.vue'
import JobTable from '../components/JobTable.vue'
import { dueLabel, nextStep, WARNING_DAYS } from '../lib/job'
import { EXPORT_STEPS, IMPORT_STEPS, JOB_TYPE_IDS, JOB_TYPES } from '../lib/jobTypes'
import { useJobStore } from '../stores/jobs'

const store = useJobStore()
const active = computed(() => store.sorted.filter((j) => !j.completed))
const urgent = computed(() => active.value.filter((j) => dueLabel(j)))
const waitingFor = (step: string) => active.value.filter((j) => nextStep(j)?.id === step).length
const pipelines = computed(() =>
  [
    { title: 'Export jobs by next step', steps: EXPORT_STEPS },
    { title: 'Import jobs by next step', steps: IMPORT_STEPS },
  ].filter((p) => active.value.some((j) => JOB_TYPES[j.type].steps === p.steps)),
)
const byType = computed(() => JOB_TYPE_IDS.map((t) => ({ t, n: active.value.filter((j) => j.type === t).length })).filter((x) => x.n))
</script>

<template>
  <h1>Dashboard</h1>
  <EmptyState v-if="!store.jobs.length" />
  <template v-else>
    <p class="lead">
      {{ active.length }} active {{ active.length === 1 ? 'job' : 'jobs' }}<template v-for="x in byType" :key="x.t">
        · <RouterLink :to="`/jobs?type=${x.t}`">{{ x.n }} {{ JOB_TYPES[x.t].label.toLowerCase() }}</RouterLink></template>
    </p>
    <section v-for="p in pipelines" :key="p.title">
      <h2>{{ p.title }}</h2>
      <ol class="pipeline" :style="{ '--count': p.steps.length }">
        <li v-for="s in p.steps" :key="s.id">
          <RouterLink :to="`/jobs?next=${s.id}`" :class="{ zero: !waitingFor(s.id) }"><strong>{{ waitingFor(s.id) }}</strong><span>{{ s.label }}</span></RouterLink>
        </li>
      </ol>
    </section>
    <section v-if="urgent.length">
      <h2>Needs attention</h2>
      <p class="muted">Due within {{ WARNING_DAYS }} days, or late. SI due: an export near its cut-off (or ETD) with no SI prepared. K1 due: an import near its ETA with no K1 prepared.</p>
      <JobTable :jobs="urgent" />
    </section>
    <section>
      <h2>Recently updated</h2>
      <JobTable :jobs="store.sorted.slice(0, 5)" />
    </section>
  </template>
</template>
