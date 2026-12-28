<script setup lang="ts">
import { allPlaces } from '../lib/ports'
/** Suggests the ports or airports the app knows, for boxes with list="places". */
defineProps<{ air?: boolean }>()
const places = allPlaces()
</script>
<template><datalist id="places"><option v-for="p in places.filter((x) => x.air === !!air)" :key="p.name" :value="p.name" /></datalist></template>
