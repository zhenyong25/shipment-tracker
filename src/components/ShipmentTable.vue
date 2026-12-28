<script setup lang="ts">
import StatusBadge from './StatusBadge.vue'
import { formatDate, type Shipment } from '../lib/shipment'

defineProps<{ shipments: Shipment[] }>()
</script>

<template>
  <table class="ships">
    <thead>
      <tr><th>Reference</th><th>Customer</th><th>Route</th><th>ETA</th><th>Status</th></tr>
    </thead>
    <tbody>
      <tr v-for="s in shipments" :key="s.id">
        <td><RouterLink :to="`/shipments/${s.id}`" class="ref">{{ s.reference }}</RouterLink></td>
        <td>{{ s.customer }}</td>
        <td>{{ s.origin }} → {{ s.destination }}</td>
        <td class="eta"><span class="cell-label">ETA </span>{{ formatDate(s.eta) }}</td>
        <td><StatusBadge :shipment="s" /></td>
      </tr>
    </tbody>
  </table>
</template>
