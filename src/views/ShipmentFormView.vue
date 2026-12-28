<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import NotFoundView from './NotFoundView.vue'
import type { ShipmentDetails } from '../lib/shipment'
import { useShipmentStore } from '../stores/shipments'

const props = defineProps<{ id?: string }>()
const store = useShipmentStore()
const router = useRouter()

const existing = props.id ? store.byId(props.id) : undefined
const form = reactive<ShipmentDetails>({
  reference: existing?.reference ?? '',
  customer: existing?.customer ?? '',
  origin: existing?.origin ?? '',
  destination: existing?.destination ?? '',
  carrier: existing?.carrier ?? '',
  trackingNumber: existing?.trackingNumber ?? '',
  eta: existing?.eta ?? '',
})
const error = ref('')

const REQUIRED = { reference: 'Reference', customer: 'Customer', origin: 'Origin', destination: 'Destination' } as const

function save() {
  const details = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()])) as unknown as ShipmentDetails
  const missing = (Object.keys(REQUIRED) as (keyof typeof REQUIRED)[]).filter((k) => !details[k])
  if (missing.length) {
    error.value = `Fill in: ${missing.map((k) => REQUIRED[k]).join(', ')}.`
    return
  }
  try {
    let id = props.id
    if (id) store.update(id, details)
    else id = store.add(details)
    router.push(`/shipments/${id}`)
  } catch (e) {
    error.value = `Not saved. ${(e as Error).message}`
  }
}
</script>

<template>
  <NotFoundView v-if="id && !existing" />
  <template v-else>
    <h1>{{ id ? 'Edit shipment' : 'New shipment' }}</h1>
    <form class="form" @submit.prevent="save">
      <label>Reference <input v-model="form.reference" required maxlength="60" /></label>
      <label>Customer <input v-model="form.customer" required maxlength="120" /></label>
      <label>Origin <input v-model="form.origin" required maxlength="120" /></label>
      <label>Destination <input v-model="form.destination" required maxlength="120" /></label>
      <label>Carrier (optional) <input v-model="form.carrier" maxlength="120" /></label>
      <label>Tracking number (optional) <input v-model="form.trackingNumber" maxlength="60" /></label>
      <label>Expected delivery (optional) <input v-model="form.eta" type="date" /></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="row">
        <button class="btn primary">{{ id ? 'Save changes' : 'Create shipment' }}</button>
        <RouterLink :to="id ? `/shipments/${id}` : '/shipments'" class="btn">Cancel</RouterLink>
      </div>
    </form>
  </template>
</template>
