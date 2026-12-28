<script setup lang="ts">
import { useShipmentStore } from '../stores/shipments'
const store = useShipmentStore()
</script>

<template>
  <div class="empty">
    <h2>No shipments yet</h2>
    <p>Add your first one, or load six made-up shipments to look around.</p>
    <div class="row">
      <RouterLink to="/shipments/new" class="btn primary">New shipment</RouterLink>
      <button type="button" class="btn" @click="store.loadSample()">Load sample data</button>
    </div>
  </div>
</template>
