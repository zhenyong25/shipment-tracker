<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import CustomerSheet from '../components/CustomerSheet.vue'
import RecordsGate from '../components/RecordsGate.vue'
defineProps<{ name: string }>()
</script>

<template>
  <RouterLink to="/customers" class="back"><ArrowLeft />Customers</RouterLink>
  <RecordsGate><CustomerSheet :name="name" /></RecordsGate>
</template>
