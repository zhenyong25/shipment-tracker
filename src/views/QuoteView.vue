<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import QuoteForm from '../components/QuoteForm.vue'
import RecordsGate from '../components/RecordsGate.vue'
defineProps<{ id: string }>()
</script>

<template>
  <RouterLink to="/quotes" class="back"><ArrowLeft />Quotations</RouterLink>
  <RecordsGate><QuoteForm :id="id" /></RecordsGate>
</template>
