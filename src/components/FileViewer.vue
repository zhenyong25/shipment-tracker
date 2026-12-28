<script setup lang="ts">
import { Download, ExternalLink, X } from '@lucide/vue'
import { ref, shallowRef, watch } from 'vue'
import { asPdf, FILE_KINDS, files, saveToDevice, viewing } from '../lib/files'
import PdfView from './PdfView.vue'

const dialog = ref<HTMLDialogElement>()
const pdf = shallowRef<Blob>()
const error = ref('')

watch(viewing, async (file) => {
  pdf.value = undefined
  error.value = ''
  if (!file) return dialog.value?.close()
  dialog.value?.showModal()
  try {
    const found = await files.get(file.id)
    if (viewing.value === file) pdf.value = found
  } catch (e) {
    if (viewing.value === file) error.value = (e as Error).message
  }
}, { flush: 'post' })

/** The browser's own viewer can print and search. */
function openInTab() {
  const url = URL.createObjectURL(asPdf(pdf.value!))
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
const close = () => { viewing.value = undefined }
</script>

<template>
  <dialog ref="dialog" class="dialog viewer" aria-labelledby="viewer-title" @cancel.prevent="close" @click.self="close">
    <div v-if="viewing" class="viewer-in">
      <div class="viewer-head">
        <div><h2 id="viewer-title">{{ FILE_KINDS[viewing.kind].label }} {{ viewing.refNo }}</h2><small>{{ viewing.name }}</small></div>
        <button type="button" class="btn" :disabled="!pdf" @click="openInTab"><ExternalLink />New tab</button>
        <button type="button" class="btn primary" :disabled="!pdf" @click="saveToDevice(pdf!, viewing.name)"><Download />Download</button>
        <button type="button" class="icon-btn" aria-label="Close" title="Close" @click="close"><X /></button>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <PdfView v-else-if="pdf" :file="pdf" />
      <p v-else class="muted" role="status">Fetching the PDF…</p>
    </div>
  </dialog>
</template>
