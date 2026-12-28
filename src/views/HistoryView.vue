<script setup lang="ts">
import { Search } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import HistoryList from '../components/HistoryList.vue'
import { useSessionStore } from '../stores/session'

const session = useSessionStore()
const people = ref<{ user_id: string; name: string }[]>([])
const person = ref('')
const jobNo = ref('')
onMounted(async () => { people.value = await session.staff().catch(() => []) }) // Without the names, everything still shows.
</script>

<template>
  <div class="head"><div><h1>History</h1><p class="muted">Who added, changed or deleted something, on every job. Nobody can edit this list in the app.</p></div></div>
  <div class="filters">
    <label class="grow">Job number <span class="with-icon"><Search /><input v-model="jobNo" type="search" placeholder="Also finds deleted jobs" /></span></label>
    <label>Person <select v-model="person"><option value="">Everyone</option><option v-for="p in people" :key="p.user_id" :value="p.user_id">{{ p.name }}</option></select></label>
  </div>
  <HistoryList :user-id="person" :job-no="jobNo" />
</template>
