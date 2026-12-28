<script setup lang="ts">
import { Check, Copy, Save, Ship, Trash2 } from '@lucide/vue'
import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import PriceLines from './PriceLines.vue'
import PlaceList from './PlaceList.vue'
import { CHARGES } from '../lib/charges'
import { ask } from '../lib/confirm'
import { JOB_TYPE_IDS, JOB_TYPES } from '../lib/jobTypes'
import { newLine, newRate } from '../lib/quotes'
import { useRecordForm } from '../lib/recordForm'
import { useRecordStore } from '../stores/records'

const props = defineProps<{ id: string }>()
const router = useRouter()
const store = useRecordStore()
const isNew = props.id === 'new'
const gone = !isNew && !store.row('rate', props.id)
const { form, version, changed, busy, error, save, forget } = useRecordForm('rate', props.id, () => ({ ...newRate(), lines: [newLine('sea_export', 'c20'), newLine('sea_export', 'c40')] }))
const types = JOB_TYPE_IDS.filter((t) => t !== 'warehouse')
watch(() => form.type, (type) => { for (const l of form.lines) if (!CHARGES[type].some((c) => c.id === l.chargeId)) l.chargeId = CHARGES[type][0]!.id })
const problem = computed(() => (!form.carrier.trim() ? 'Enter the carrier.' : !form.pol.trim() || !form.pod.trim() ? 'Enter where it goes from and to.' : form.lines.some((l) => l.cost !== undefined) ? '' : 'Enter at least one cost.'))
async function keep() {
  if (problem.value) return void (error.value = problem.value)
  if ((await save()) && isNew) router.replace(`/rates/${form.id}`)
}
/** For next month's prices. The old rate stays. */
async function again() {
  const next = { ...JSON.parse(JSON.stringify(form)), id: crypto.randomUUID(), validFrom: undefined, validUntil: undefined }
  try {
    await store.save('rate', next)
    router.push(`/rates/${next.id}`)
  } catch (e) {
    error.value = `Not copied. ${(e as Error).message}`
  }
}
async function remove() {
  if (!(await ask('Delete this rate?', 'Quotations that were made with it stay as they are.', 'Delete rate'))) return
  try {
    await store.remove(form.id)
    forget()
    router.push('/quotes?show=rates')
  } catch (e) {
    error.value = `Not deleted. ${(e as Error).message}`
  }
}
</script>

<template>
  <div v-if="gone" class="empty"><h2>This rate no longer exists</h2><p>Someone may have deleted it.</p></div>
  <form v-else @submit.prevent="keep">
    <div class="head"><h1>{{ isNew ? 'New carrier rate' : form.carrier || 'Carrier rate' }}</h1>
      <div v-if="version" class="row"><button type="button" class="btn" @click="again"><Copy />Copy for new prices</button><button type="button" class="btn danger" @click="remove"><Trash2 />Delete</button></div></div>
    <section class="panel">
      <h2><Ship />Carrier and route</h2>
      <div class="form">
        <label>Carrier or agent <input v-model="form.carrier" maxlength="120" required /></label>
        <label>Service <select v-model="form.type"><option v-for="t in types" :key="t" :value="t">{{ JOB_TYPES[t].label }}</option></select></label>
        <label>Transit time <input v-model="form.transit" maxlength="60" placeholder="7 days, direct" /></label>
        <label>From <input v-model="form.pol" list="places" maxlength="120" required /></label>
        <label>To <input v-model="form.pod" list="places" maxlength="120" required /></label>
        <label>Valid from <input v-model="form.validFrom" type="date" /></label>
        <label>Valid until <input v-model="form.validUntil" type="date" /></label>
        <label class="wide">Notes, not shown to customers <textarea v-model="form.notes" rows="2" maxlength="1000" /></label>
      </div>
    </section>
    <section><h2>What it costs us</h2><PriceLines v-model="form.lines" :type="form.type" /></section>
    <div class="row after"><button class="btn primary" :disabled="busy || (!changed && !isNew)"><component :is="changed || isNew ? Save : Check" />{{ busy ? 'Saving…' : changed || isNew ? 'Save rate' : 'Saved' }}</button></div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <PlaceList :air="form.type.startsWith('air')" />
  </form>
</template>
