<script setup lang="ts">
import { ArrowDownToLine, ArrowUpFromLine } from '@lucide/vue'
import { computed } from 'vue'
import { nextStep } from '../lib/job'
import { EXPORT_STEPS, IMPORT_STEPS, JOB_TYPES } from '../lib/jobTypes'
import { stepIcon } from '../lib/icons'
import { useJobStore } from '../stores/jobs'

/** How many jobs wait for each step. Choosing a step filters the list. */
const next = defineModel<string>({ required: true })
const store = useJobStore()
const active = computed(() => store.jobs.filter((j) => !j.completed))
const waitingFor = (step: string) => active.value.filter((j) => nextStep(j)?.id === step).length
const pipelines = computed(() =>
  [
    { kind: 'import', title: 'Imports by next step', icon: ArrowDownToLine, steps: IMPORT_STEPS },
    { kind: 'export', title: 'Exports by next step', icon: ArrowUpFromLine, steps: EXPORT_STEPS },
  ].filter((p) => active.value.some((j) => JOB_TYPES[j.type].steps === p.steps)),
)
</script>

<template>
  <section v-for="p in pipelines" :key="p.kind" class="pipe" :class="p.kind">
    <h2><component :is="p.icon" />{{ p.title }}</h2>
    <ol class="pipeline" :style="{ '--count': p.steps.length }">
      <li v-for="s in p.steps" :key="s.id">
        <button type="button" :class="{ zero: !waitingFor(s.id) }" :aria-pressed="next === s.id" @click="next = next === s.id ? '' : s.id">
          <component :is="stepIcon(s.id)" /><strong>{{ waitingFor(s.id) }}</strong><span>{{ s.label }}</span>
        </button>
      </li>
    </ol>
  </section>
</template>
