<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '../components/EmptyState.vue'
import ShipmentTable from '../components/ShipmentTable.vue'
import { currentStatus, isDelayed, matches, STAGES } from '../lib/shipment'
import { useShipmentStore } from '../stores/shipments'

const store = useShipmentStore()
const route = useRoute()
const router = useRouter()

// Filters live in the address, so a filtered list can be bookmarked.
const queryParam = (key: string) =>
  computed({
    get: () => String(route.query[key] ?? ''),
    set: (value) => router.replace({ query: { ...route.query, [key]: value || undefined } }),
  })
const search = queryParam('q')
const status = queryParam('status')

const results = computed(() =>
  store.sorted.filter(
    (s) =>
      matches(s, search.value) &&
      (!status.value || (status.value === 'delayed' ? isDelayed(s) : currentStatus(s) === status.value)),
  ),
)
</script>

<template>
  <h1>Shipments</h1>
  <EmptyState v-if="!store.shipments.length" />
  <template v-else>
    <div class="filters">
      <label class="grow">Search
        <input v-model="search" type="search" placeholder="Reference, customer, place or carrier" />
      </label>
      <label>Status
        <select v-model="status">
          <option value="">All</option>
          <option value="delayed">Delayed</option>
          <option v-for="s in STAGES" :key="s.id" :value="s.id">{{ s.label }}</option>
        </select>
      </label>
    </div>
    <p class="muted" role="status">{{ results.length }} of {{ store.shipments.length }} shown</p>
    <ShipmentTable v-if="results.length" :shipments="results" />
    <div v-else class="empty">
      <h2>No matches</h2>
      <RouterLink to="/shipments" class="btn">Clear filters</RouterLink>
    </div>
  </template>
</template>
