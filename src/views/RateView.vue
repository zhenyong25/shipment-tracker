<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import RecordsGate from '../components/RecordsGate.vue'
import RateForm from '../components/RateForm.vue'
defineProps<{ id: string }>()
</script>

<template>
  <RouterLink to="/quotes?show=rates" class="back"><ArrowLeft />Carrier rates</RouterLink>
  <RecordsGate><RateForm :id="id" /></RecordsGate>
</template>
