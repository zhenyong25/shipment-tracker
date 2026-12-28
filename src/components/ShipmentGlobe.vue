<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { Globe, type GlobeVoyage } from '../lib/globe'

const props = defineProps<{ voyages: GlobeVoyage[]; selected: string | null }>()
const emit = defineEmits<{ select: [id: string | null] }>()
const box = ref<HTMLElement>()
const globe = shallowRef<Globe>()
const failed = ref(false)

onMounted(() => {
  try {
    globe.value = new Globe(box.value!, (id) => emit('select', id))
  } catch {
    failed.value = true // Usually a browser with 3D graphics turned off.
    return
  }
  globe.value.setVoyages(props.voyages)
  globe.value.select(props.selected)
})
onBeforeUnmount(() => globe.value?.dispose())
watch(() => props.voyages, (voyages) => globe.value?.setVoyages(voyages))
watch(() => [props.selected, props.voyages.some((v) => v.id === props.selected), props.voyages.map((v) => v.id).join()] as const, () => globe.value?.select(props.selected))
</script>

<template>
  <p v-if="failed" class="globe-message">This browser can't show the 3D map. Everything is still in the list.</p>
  <template v-else>
    <div ref="box" class="globe-box"></div>
    <div class="globe-tools">
      <button type="button" aria-label="Zoom in" @click="globe?.zoom(0.7)">+</button>
      <button type="button" aria-label="Zoom out" @click="globe?.zoom(1.4)">−</button>
      <button v-if="selected" type="button" class="wide" @click="emit('select', null)">Whole globe</button>
    </div>
  </template>
</template>
