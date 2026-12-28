<script setup lang="ts">
import { LayoutList, MapPinOff } from '@lucide/vue'
</script>

<template>
  <div class="empty">
  <span class="tile"><MapPinOff /></span>
  <h1>Page not found</h1>
  <p><RouterLink to="/jobs" class="btn"><LayoutList />Go to all jobs</RouterLink></p>
  </div>
</template>
