<script setup lang="ts">
import { CloudUpload, Plus } from '@lucide/vue'
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { creditCheck } from '../lib/creditCheck'
import { TYPE_ICONS } from '../lib/icons'
import { customer } from '../lib/job'
import { JOB_TYPE_IDS, JOB_TYPES, type JobType } from '../lib/jobTypes'
import { useJobStore } from '../stores/jobs'

const store = useJobStore()
const router = useRouter()
const type = ref<JobType>('sea_export')
const jobNo = ref(store.suggestJobNo(type.value))
const billTo = ref('')
const error = ref('')
const saving = ref(false)
const customers = [...new Set(store.jobs.map(customer).filter(Boolean))].sort()
watch(type, (t) => (jobNo.value = store.suggestJobNo(t)))

async function save() {
  if (saving.value || !(await creditCheck(billTo.value))) return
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
  <p class="notice"><CloudUpload /> Have the booking confirmation? <RouterLink to="/upload">Upload it</RouterLink> to fill in the job sheet.</p>
  <form class="form panel" @submit.prevent="save">
    <fieldset class="types wide">
      <legend>Job type</legend>
      <label v-for="t in JOB_TYPE_IDS" :key="t"><input v-model="type" type="radio" name="type" :value="t" /><component :is="TYPE_ICONS[t]" /><span>{{ JOB_TYPES[t].label }}</span></label>
    </fieldset>
    <label>Job number <input v-model="jobNo" required maxlength="40" /></label>
    <label>Bill to (optional) <input v-model="billTo" list="customers" maxlength="120" /></label>
    <datalist id="customers"><option v-for="c in customers" :key="c" :value="c" /></datalist>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="row"><button class="btn primary" :disabled="saving"><Plus />{{ saving ? 'Saving…' : 'Create job' }}</button></div>
  </form>
</template>
