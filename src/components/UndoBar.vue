<script setup lang="ts">
import { BadgeCheck, Undo2 } from '@lucide/vue'
defineProps<{ last?: { text: string; undo: () => Promise<void> } }>()
</script>

<template>
  <p v-if="last" class="undo-bar" role="status"><BadgeCheck /><span class="fill">{{ last.text }}</span><button type="button" class="btn small" @click="last.undo()"><Undo2 />Undo</button></p>
</template>
