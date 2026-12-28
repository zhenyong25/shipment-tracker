<script setup lang="ts">
import { computed } from 'vue'
import EmptyState from '../components/EmptyState.vue'
import ShipmentTable from '../components/ShipmentTable.vue'
import { STAGES } from '../lib/shipment'
import { useShipmentStore } from '../stores/shipments'

const store = useShipmentStore()
const active = computed(() => store.shipments.length - store.countByStatus('delivered'))
</script>

<template>
  <h1>Dashboard</h1>
  <EmptyState v-if="!store.shipments.length" />
  <template v-else>
    <p class="lead">
      {{ active }} active {{ active === 1 ? 'shipment' : 'shipments' }},
      <RouterLink to="/shipments?status=delayed">{{ store.delayed.length }} delayed</RouterLink>
    </p>
    <ol class="pipeline">
      <li v-for="stage in STAGES" :key="stage.id">
        <RouterLink :to="`/shipments?status=${stage.id}`" :class="{ zero: !store.countByStatus(stage.id) }">
          <strong>{{ store.countByStatus(stage.id) }}</strong>
          <span>{{ stage.label }}</span>
        </RouterLink>
      </li>
    </ol>
    <section v-if="store.delayed.length">
      <h2>Needs attention</h2>
      <p class="muted">Past the expected delivery date and not delivered.</p>
      <ShipmentTable :shipments="store.delayed" />
    </section>
    <section>
      <h2>Recently updated</h2>
      <ShipmentTable :shipments="store.sorted.slice(0, 5)" />
    </section>
  </template>
</template>
