<script setup lang="ts">
import { BRAND, logoUrl } from '../lib/brand'
</script>

<template>
  <span class="brand">
    <img v-if="logoUrl" :src="logoUrl" :alt="BRAND" />
    <strong v-else>{{ BRAND }}</strong>
    <span class="brand-sub">Shipment tracking</span>
  </span>
</template>
