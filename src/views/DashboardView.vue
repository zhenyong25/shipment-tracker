<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '../components/EmptyState.vue'
import JobTable from '../components/JobTable.vue'
import VoyageBoard from '../components/VoyageBoard.vue'
import { dueLabel, nextStep, WARNING_DAYS } from '../lib/job'
import { EXPORT_STEPS, IMPORT_STEPS, JOB_TYPES } from '../lib/jobTypes'
import { direction, hasVoyage, type Direction } from '../lib/voyage'
import { useJobStore } from '../stores/jobs'

const store = useJobStore()
const route = useRoute()
const router = useRouter()

// The choice lives in the address, so it survives a reload.
const show = computed(() => (['import', 'export'].includes(String(route.query.show)) ? (route.query.show as Direction) : undefined))
const choose = (value?: Direction) => router.replace({ query: { ...route.query, show: value } })

const active = computed(() => store.sorted.filter((j) => !j.completed))
const travelling = computed(() => active.value.filter(hasVoyage))
const count = (d?: Direction) => travelling.value.filter((j) => !d || direction(j) === d).length
const inView = computed(() => (show.value ? travelling.value.filter((j) => direction(j) === show.value) : active.value))
const urgent = computed(() => inView.value.filter((j) => dueLabel(j)))
const recent = computed(() => store.sorted.filter((j) => !show.value || (hasVoyage(j) && direction(j) === show.value)).slice(0, 5))
const others = computed(() => active.value.length - travelling.value.length)

const waitingFor = (step: string) => active.value.filter((j) => nextStep(j)?.id === step).length
const pipelines = computed(() =>
  [
    { direction: 'import', title: 'Imports by next step', steps: IMPORT_STEPS },
    { direction: 'export', title: 'Exports by next step', steps: EXPORT_STEPS },
  ].filter((p) => (!show.value || p.direction === show.value) && active.value.some((j) => JOB_TYPES[j.type].steps === p.steps)),
)
const OPTIONS: { value?: Direction; label: string }[] = [{ label: 'All' }, { value: 'import', label: 'Imports' }, { value: 'export', label: 'Exports' }]
</script>

<template>
  <template v-if="!store.jobs.length">
    <h1>Shipments</h1>
    <VoyageBoard :jobs="[]"><template #empty><EmptyState /></template></VoyageBoard>
  </template>
  <template v-else>
    <div class="head home-head">
      <div>
        <h1>Shipments</h1>
        <p class="muted">{{ active.length }} active {{ active.length === 1 ? 'job' : 'jobs' }}<template v-if="others">, including {{ others }} for <RouterLink to="/jobs">transport or warehouse</RouterLink></template></p>
      </div>
      <div class="segments" role="group" aria-label="Show">
        <button v-for="o in OPTIONS" :key="o.label" type="button" :class="o.value" :aria-pressed="show === o.value" @click="choose(o.value)">{{ o.label }} <span>{{ count(o.value) }}</span></button>
      </div>
    </div>
    <VoyageBoard :jobs="show ? inView : travelling" />

    <section v-for="p in pipelines" :key="p.title">
      <h2>{{ p.title }}</h2>
      <ol class="pipeline" :class="p.direction" :style="{ '--count': p.steps.length }">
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
    <section v-if="recent.length">
      <h2>Recently updated</h2>
      <JobTable :jobs="recent" />
    </section>
  </template>
</template>
