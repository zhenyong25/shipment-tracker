<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { JOB_TYPE_IDS, JOB_TYPES, type JobType } from '../lib/jobTypes'
import { useJobStore } from '../stores/jobs'

const store = useJobStore()
const router = useRouter()
const type = ref<JobType>('sea_export')
const jobNo = ref(store.suggestJobNo(type.value))
const billTo = ref('')
const error = ref('')
const saving = ref(false)
watch(type, (t) => (jobNo.value = store.suggestJobNo(t)))

async function save() {
  if (saving.value) return
  saving.value = true
  try {
    const id = await store.create(type.value, jobNo.value, (job) => {
      if (billTo.value.trim()) job.fields.billTo = billTo.value.trim()
    })
    router.push(`/jobs/${id}`)
  } catch (e) {
    error.value = `Not saved. ${(e as Error).message}`
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <h1>New job</h1>
  <p class="muted">Have the booking confirmation? <RouterLink to="/upload">Upload it</RouterLink> to fill in the job sheet.</p>
  <form class="form" @submit.prevent="save">
    <label>Job type <select v-model="type"><option v-for="t in JOB_TYPE_IDS" :key="t" :value="t">{{ JOB_TYPES[t].label }}</option></select></label>
    <label>Job number <input v-model="jobNo" required maxlength="40" /></label>
    <label>Bill to (optional) <input v-model="billTo" maxlength="120" /></label>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="row"><button class="btn primary" :disabled="saving">{{ saving ? 'Saving…' : 'Create job' }}</button></div>
  </form>
</template>
