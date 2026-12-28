<script setup lang="ts">
import { computed } from 'vue'
import { currentStatus, isDelayed, stageLabel, type Shipment } from '../lib/shipment'

const props = defineProps<{ shipment: Shipment }>()
const status = computed(() => currentStatus(props.shipment))
</script>

<template>
  <span class="badges">
    <span class="badge" :class="{ done: status === 'delivered' }">{{ stageLabel(status) }}</span>
    <span v-if="isDelayed(shipment)" class="badge late">Delayed</span>
  </span>
</template>
