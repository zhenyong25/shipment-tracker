<script setup lang="ts">
import { Globe2, Minus, Plus } from '@lucide/vue'
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { Globe, type GlobeVoyage, type Inset } from '../lib/globe'

const props = withDefaults(defineProps<{ voyages?: GlobeVoyage[]; selected?: string | null; inset?: Inset; tools?: boolean; /** Example routes with craft that keep moving. */ tour?: 'playing' | 'paused'; /** Moves in on Malaysia. */ close?: boolean }>(), { voyages: () => [], selected: null })
const emit = defineEmits<{ select: [id: string | null]; /** How far a craft on the tour is. */ sail: [id: string, fraction: number] }>()
const box = ref<HTMLElement>()
const globe = shallowRef<Globe>()
const failed = ref(false)
const ready = ref(false)

onMounted(() => {
  try {
    globe.value = new Globe(box.value!, (id) => emit('select', id), () => (ready.value = true))
  } catch {
    failed.value = true // Usually a browser with 3D graphics turned off.
    return
  }
  if (props.inset) globe.value.setInset(props.inset)
  globe.value.onSail = (id, fraction) => emit('sail', id, fraction)
  if (props.tour) globe.value.setTour(props.tour === 'paused')
  globe.value.setVoyages(props.voyages)
  globe.value.select(props.selected)
})
onBeforeUnmount(() => globe.value?.dispose())
watch(() => props.inset, (inset) => inset && globe.value?.setInset(inset))
watch(() => props.tour, (tour) => tour && globe.value?.setTour(tour === 'paused'))
watch(() => props.close, (close) => globe.value?.approach(!!close))
watch(() => props.voyages, (voyages) => globe.value?.setVoyages(voyages))
watch(() => [props.selected, props.voyages.some((v) => v.id === props.selected), props.voyages.map((v) => v.id).join()] as const, () => globe.value?.select(props.selected))
</script>

<template>
  <p v-if="failed && tools" class="globe-message">This browser can't show the 3D map. Everything is still in the list.</p>
  <template v-else-if="!failed">
    <div ref="box" class="globe-box" :class="{ ready }"></div>
    <div v-if="tools" class="globe-tools">
      <button type="button" aria-label="Zoom in" title="Zoom in" @click="globe?.zoom(0.7)"><Plus /></button>
      <button type="button" aria-label="Zoom out" title="Zoom out" @click="globe?.zoom(1.4)"><Minus /></button>
      <button type="button" aria-label="Whole globe" title="Whole globe" :disabled="!selected" @click="emit('select', null)"><Globe2 /></button>
    </div>
  </template>
</template>
