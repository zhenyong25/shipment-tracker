<script setup lang="ts">
import { Share2, Trash2 } from '@lucide/vue'
import { computed, ref } from 'vue'
import { ask } from '../lib/confirm'
import { customer } from '../lib/job'
import { loadJobs, saveJobs } from '../lib/storage'
import { useJobStore } from '../stores/jobs'

/** Offers to move jobs from before there was a shared database. */
const store = useJobStore()
const local = ref(loadJobs())
const picked = ref(local.value.filter((j) => !j.jobNo.startsWith('SAMPLE-')).map((j) => j.id))
const errors = ref<string[]>([])
const moved = ref(0)
const busy = ref(false)
const count = computed(() => `${picked.value.length} ${picked.value.length === 1 ? 'job' : 'jobs'}`)

function forget(ids: string[]) {
  const left = loadJobs().filter((j) => !ids.includes(j.id))
  saveJobs(left)
  local.value = left
  picked.value = picked.value.filter((id) => !ids.includes(id))
}
async function move() {
  busy.value = true
  errors.value = []
  for (const job of local.value.filter((j) => picked.value.includes(j.id))) {
    try {
      await store.importJob(job)
      forget([job.id]) // Only once the database has it.
      moved.value++
    } catch (e) {
      errors.value.push(`${job.jobNo} wasn't moved. ${(e as Error).message}`)
    }
  }
  busy.value = false
}
async function discard() {
  const ids = [...picked.value]
  if (await ask(`Delete ${count.value} from this browser?`, "The ticked jobs won't be moved. This can't be undone.", 'Delete')) forget(ids)
}
</script>

<template>
  <p v-if="moved" class="notice" role="status">{{ moved }} {{ moved === 1 ? 'job' : 'jobs' }} moved. Everyone on the staff list can see {{ moved === 1 ? 'it' : 'them' }} now.</p>
  <section v-if="local.length" class="panel move">
    <h2>Jobs only in this browser</h2>
    <p class="muted">These were saved before the shared database. Tick the ones that everyone should see.</p>
    <ul>
      <li v-for="j in local" :key="j.id"><label class="check"><input v-model="picked" type="checkbox" :value="j.id" :disabled="busy" /> {{ j.jobNo }}<template v-if="customer(j)"> · {{ customer(j) }}</template></label></li>
    </ul>
    <p v-for="e in errors" :key="e" class="error" role="alert">{{ e }}</p>
    <div class="row">
      <button type="button" class="btn primary" :disabled="busy || !picked.length" @click="move"><Share2 />{{ busy ? 'Moving…' : `Move ${count}` }}</button>
      <button type="button" class="btn danger" :disabled="busy || !picked.length" @click="discard"><Trash2 />Delete from this browser</button>
    </div>
  </section>
</template>
