<script setup lang="ts">
import { computed } from 'vue'
import { nextStep, type Job } from '../lib/job'
import { STEPS_OF } from '../lib/jobKinds'
import { stepIcon } from '../lib/icons'

/** The steps of one process, and how many jobs wait for each. Choosing a step filters the list. */
const props = defineProps<{ kind: 'import' | 'export'; jobs: Job[] }>()
const next = defineModel<string>({ required: true })
const steps = computed(() => STEPS_OF[props.kind].map((s) => ({ ...s, waiting: props.jobs.filter((j) => !j.completed && nextStep(j)?.id === s.id).length })))
</script>

<template>
  <section class="pipe" :class="kind">
    <h2>{{ kind === 'import' ? 'Import steps' : 'Export steps' }}</h2>
    <p>The number is how many jobs are waiting for that step. Choose a step to see them.</p>
    <ol class="pipeline" :style="{ '--count': steps.length }">
      <li v-for="s in steps" :key="s.id">
        <button type="button" :class="{ zero: !s.waiting }" :aria-pressed="next === s.id" :aria-label="`${s.label}: ${s.waiting} waiting`" @click="next = next === s.id ? '' : s.id">
          <span class="node"><component :is="stepIcon(s.id)" /><b v-if="s.waiting">{{ s.waiting }}</b></span><span class="name">{{ s.label }}</span>
        </button>
      </li>
    </ol>
  </section>
</template>
