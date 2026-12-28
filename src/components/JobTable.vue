<script setup lang="ts">
import { customer, dueLabel, formatDate, progressLabel, type Job } from '../lib/job'
import { isImport, JOB_TYPES } from '../lib/jobTypes'

defineProps<{ jobs: Job[] }>()
</script>

<template>
  <table class="list">
    <thead>
      <tr><th>Job</th><th>Customer</th><th>Vessel / flight</th><th>Route</th><th>ETD / ETA</th><th>Next</th></tr>
    </thead>
    <tbody>
      <tr v-for="j in jobs" :key="j.id">
        <td><RouterLink :to="`/jobs/${j.id}`" class="ref">{{ j.jobNo }}</RouterLink><small>{{ JOB_TYPES[j.type].label }}</small></td>
        <td>{{ customer(j) || 'Not set' }}</td>
        <td>{{ j.fields.vessel }}<small v-if="j.fields.bookingNo || j.fields.mblNo">{{ j.fields.bookingNo || j.fields.mblNo }}</small></td>
        <td>{{ j.fields.pol || '?' }} → {{ j.fields.pod || '?' }}</td>
        <td class="eta"><small>{{ isImport(j.type) ? 'ETA' : 'ETD' }}</small>{{ formatDate(isImport(j.type) ? j.fields.etaPod : j.fields.etdPol) }}</td>
        <td><span class="badges">
          <span class="badge" :class="{ done: j.completed }">{{ progressLabel(j) }}</span>
          <span v-if="dueLabel(j)" class="badge late">{{ dueLabel(j) }}</span>
        </span></td>
      </tr>
    </tbody>
  </table>
</template>
