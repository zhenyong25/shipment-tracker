<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import NotFoundView from './NotFoundView.vue'
import StatusBadge from '../components/StatusBadge.vue'
import { currentStatus, formatDate, formatDateTime, nextStage, STAGES, stageLabel, type Status } from '../lib/shipment'
import { useShipmentStore } from '../stores/shipments'

const props = defineProps<{ id: string }>()
const store = useShipmentStore()
const router = useRouter()

const shipment = computed(() => store.byId(props.id))
const history = computed(() => [...(shipment.value?.events ?? [])].reverse())

function suggestedStatus(): Status {
  const status = shipment.value ? currentStatus(shipment.value) : 'booked'
  return nextStage(status) ?? status
}
const form = reactive({ status: suggestedStatus(), location: '', note: '' })
const error = ref('')

function attempt(action: () => void): boolean {
  try {
    action()
    error.value = ''
    return true
  } catch (e) {
    error.value = `Not saved. ${(e as Error).message}`
    return false
  }
}

function addUpdate() {
  if (attempt(() => store.addEvent(props.id, form.status, form.location.trim(), form.note.trim()))) {
    Object.assign(form, { status: suggestedStatus(), location: '', note: '' })
  }
}

function remove() {
  if (!confirm(`Delete ${shipment.value!.reference} and its history? This can't be undone.`)) return
  if (attempt(() => store.remove(props.id))) router.push('/shipments')
}
</script>

<template>
  <NotFoundView v-if="!shipment" />
  <template v-else>
    <div class="head">
      <div>
        <h1>{{ shipment.reference }}</h1>
        <StatusBadge :shipment="shipment" />
      </div>
      <div class="row">
        <RouterLink :to="`/shipments/${id}/edit`" class="btn">Edit</RouterLink>
        <button type="button" class="btn danger" @click="remove">Delete</button>
      </div>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <dl class="facts">
      <div><dt>Customer</dt><dd>{{ shipment.customer }}</dd></div>
      <div><dt>Route</dt><dd>{{ shipment.origin }} → {{ shipment.destination }}</dd></div>
      <div><dt>Expected delivery</dt><dd>{{ formatDate(shipment.eta) }}</dd></div>
      <div><dt>Carrier</dt><dd>{{ shipment.carrier || 'Not set' }}</dd></div>
      <div><dt>Tracking number</dt><dd>{{ shipment.trackingNumber || 'Not set' }}</dd></div>
    </dl>
    <div class="cols">
      <section>
        <h2>History</h2>
        <ol class="timeline">
          <li v-for="e in history" :key="e.id">
            <strong>{{ stageLabel(e.status) }}</strong>
            <span v-if="e.location"> · {{ e.location }}</span>
            <time :datetime="e.at">{{ formatDateTime(e.at) }}</time>
            <p v-if="e.note">{{ e.note }}</p>
          </li>
        </ol>
      </section>
      <section>
        <h2>Add an update</h2>
        <form class="form single" @submit.prevent="addUpdate">
          <label>Status
            <select v-model="form.status">
              <option v-for="s in STAGES" :key="s.id" :value="s.id">{{ s.label }}</option>
            </select>
          </label>
          <label>Location (optional) <input v-model="form.location" maxlength="120" /></label>
          <label>Note (optional) <textarea v-model="form.note" rows="3" maxlength="500" /></label>
          <div><button class="btn primary">Save update</button></div>
        </form>
      </section>
    </div>
  </template>
</template>
