<script setup lang="ts">
import { ArrowRight, Check, ChevronRight, CircleDot, TriangleAlert } from '@lucide/vue'
import { customer, dueLabel, formatDate, nextStep, progressLabel, type Job } from '../lib/job'
import { stepIcon, TYPE_ICONS } from '../lib/icons'
import { isImport, JOB_TYPES } from '../lib/jobTypes'
import PlaceName from './PlaceName.vue'
import FreeBadge from './FreeBadge.vue'
import { urgentContainers } from '../lib/freeTime'
import { permitProblems } from '../lib/customs'
import { hasVoyage, isAir } from '../lib/voyage'

/** With `picking`, each job has a box to tick. */
defineProps<{ jobs: Job[]; picking?: boolean }>()
const picked = defineModel<string[]>('picked', { default: () => [] })
const kind = (j: Job) => (hasVoyage(j) ? (isImport(j.type) ? 'import' : 'export') : '')
const done = (j: Job) => JOB_TYPES[j.type].steps.filter((s) => j.steps[s.id]).length
</script>

<template>
  <table class="list jobs">
    <thead>
      <tr><th>Job</th><th>Customer</th><th>Vessel / flight</th><th>Route</th><th>Date</th><th>Next</th></tr>
    </thead>
    <tbody>
      <tr v-for="j in jobs" :key="j.id">
        <td><span class="job-cell"><label v-if="picking" class="pick"><input v-model="picked" type="checkbox" :value="j.id" :aria-label="`Choose job ${j.jobNo}`" /></label><span class="tile" :class="kind(j)"><component :is="TYPE_ICONS[j.type]" /></span>
          <span><RouterLink :to="`/jobs/${j.id}`" class="ref">{{ j.jobNo }}</RouterLink><small>{{ JOB_TYPES[j.type].label }}</small></span></span></td>
        <td>{{ customer(j) || 'Not set' }}</td>
        <td>{{ j.fields.vessel }}<small v-if="j.fields.bookingNo || j.fields.mblNo">{{ j.fields.bookingNo || j.fields.mblNo }}</small></td>
        <td><template v-if="j.fields.pol || j.fields.pod"><PlaceName :place="j.fields.pol" :air="isAir(j)" :name="j.fields.pol || '?'" /> <ArrowRight class="arrow" aria-label="to" /> <PlaceName :place="j.fields.pod" :air="isAir(j)" :name="j.fields.pod || '?'" /></template><template v-else>Not set</template></td>
        <td class="eta"><small>{{ isImport(j.type) ? 'ETA' : 'ETD' }}</small>{{ formatDate(isImport(j.type) ? j.fields.etaPod : j.fields.etdPol) }}</td>
        <td class="next-cell"><span class="badges">
          <span class="badge" :class="{ done: j.completed }"><component :is="stepIcon(nextStep(j)!.id)" v-if="!j.completed && nextStep(j)" /><Check v-else-if="j.completed || JOB_TYPES[j.type].steps.length" /><CircleDot v-else />{{ progressLabel(j) }}</span>
          <span v-if="dueLabel(j)" class="badge late"><TriangleAlert />{{ dueLabel(j) }}</span>
          <span v-if="!j.completed && permitProblems(j).length" class="badge late"><TriangleAlert />Permit missing</span>
          <FreeBadge v-for="f in urgentContainers(j).sort((a, b) => a.left - b.left).slice(0, 1)" :key="f.index" :time="f" />
        </span>
          <span v-if="JOB_TYPES[j.type].steps.length" class="mini" :class="kind(j)" role="img" :aria-label="`${done(j)} of ${JOB_TYPES[j.type].steps.length} steps done`"><i :style="{ width: `${(done(j) / JOB_TYPES[j.type].steps.length) * 100}%` }"></i></span>
          <ChevronRight class="chevron" /></td>
      </tr>
    </tbody>
  </table>
</template>
