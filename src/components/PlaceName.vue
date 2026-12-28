<script setup lang="ts">
import { computed } from 'vue'
import { countryName, countryOf, flagUrl } from '../lib/flags'

/** The name of a port or airport, after the flag of its country. No flag when the country isn't known. */
const props = defineProps<{ name: string; /** As written in the job. */ place?: string; air?: boolean; /** The country code, when it is already known. */ country?: string }>()
const code = computed(() => props.country ?? countryOf(props.place, props.air))
const url = computed(() => flagUrl(code.value))
/** The first word stays with the flag when the name goes on to a new line. */
const first = computed(() => props.name.match(/^\S*/)![0])
</script>

<template><span class="with-flag"><img v-if="url" class="flag" :src="url" :alt="countryName(code)" :title="countryName(code)" width="21" height="14" />{{ first }}</span>{{ name.slice(first.length) }}</template>
