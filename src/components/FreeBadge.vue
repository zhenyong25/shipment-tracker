<script setup lang="ts">
import { BadgeCheck, Hourglass, TriangleAlert } from '@lucide/vue'
import { freeText, type FreeTime } from '../lib/freeTime'
defineProps<{ time: FreeTime; /** Says what it is about, where no heading does. */ named?: boolean }>()
const ICONS = { ok: Hourglass, soon: Hourglass, over: TriangleAlert, returned: BadgeCheck }
</script>

<template><span class="badge free-badge" :class="`free-${time.state}`"><component :is="ICONS[time.state]" />{{ named ? 'Free time: ' : '' }}{{ named ? freeText(time).toLowerCase() : freeText(time) }}</span></template>
