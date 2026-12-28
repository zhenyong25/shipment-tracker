<script setup lang="ts">
import { isShared } from '../config'
import { useJobStore } from '../stores/jobs'
const store = useJobStore()
</script>

<template>
  <div class="empty">
    <h2>No jobs yet</h2>
    <p>Upload a booking confirmation to open a job sheet from it, or start with a blank one.</p>
    <div class="row">
      <RouterLink to="/upload" class="btn primary">Upload document</RouterLink>
      <RouterLink to="/jobs/new" class="btn">New job</RouterLink>
      <button v-if="!isShared" type="button" class="btn" @click="store.loadSample()">Load made-up samples</button>
    </div>
  </div>
</template>
