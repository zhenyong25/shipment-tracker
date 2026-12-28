<script setup lang="ts">
import { DatabaseZap, LoaderCircle, RefreshCw } from '@lucide/vue'
import { onMounted } from 'vue'
import { useRecordStore } from '../stores/records'

/** Waits for the quotations, rates and customers, and says so when the shared database has no place for them yet. */
const store = useRecordStore()
onMounted(() => store.refresh())
</script>

<template>
  <slot v-if="store.loaded" />
  <div v-else-if="store.notSetUp" class="empty"><span class="tile"><DatabaseZap /></span><h2>One step left</h2><p>{{ store.error }} It only adds what is missing. Your jobs and files stay as they are.</p><button type="button" class="btn" @click="store.refresh()"><RefreshCw />Check again</button></div>
  <p v-else-if="store.error" class="error" role="alert">{{ store.error }} <button type="button" class="btn small" @click="store.refresh()"><RefreshCw />Try again</button></p>
  <p v-else class="muted" role="status"><LoaderCircle class="spin" /> Loading…</p>
</template>
