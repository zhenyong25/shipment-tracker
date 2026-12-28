<script setup lang="ts">
import { LoaderCircle, ZoomIn, ZoomOut } from '@lucide/vue'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import { onBeforeUnmount, ref, watch } from 'vue'
import { openPdf } from '../lib/pdf'

const props = defineProps<{ file: Blob }>()

const ZOOMS = [1, 1.5, 2, 3]
const pages = ref<HTMLDivElement>()
const zoom = ref(0)
const count = ref(0)
const busy = ref(true)
const error = ref('')
let task: PDFDocumentLoadingTask | undefined
let doc: PDFDocumentProxy | undefined
/** Goes up when the file or zoom changes, so that an older drawing stops. */
let round = 0

async function draw() {
  const mine = ++round
  const box = pages.value
  if (!box || !doc) return
  busy.value = true
  const width = (box.clientWidth - 24) * ZOOMS[zoom.value]!
  const sheets: HTMLCanvasElement[] = []
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      if (mine !== round) return
      const natural = page.getViewport({ scale: 1 }).width
      // Sharp on a high-density screen, but never so large that a phone runs out of memory.
      const pixels = Math.min(width * Math.min(devicePixelRatio, 2), 3000)
      const viewport = page.getViewport({ scale: pixels / natural })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      canvas.style.width = `${width}px`
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', `Page ${n} of ${doc.numPages}`)
      await page.render({ canvas, viewport }).promise
      if (mine !== round) return
      sheets.push(canvas)
      if (n === 1) box.replaceChildren(canvas)
      else box.append(canvas)
    }
  } catch {
    if (mine === round && !sheets.length) error.value = "This PDF can't be shown here. Download it to open it in another app."
  } finally {
    if (mine === round) busy.value = false
  }
}

function close() {
  round++
  doc = undefined
  task?.destroy()
  task = undefined
}
async function load() {
  close()
  const mine = round
  pages.value?.replaceChildren()
  busy.value = true
  error.value = ''
  count.value = 0
  zoom.value = 0
  try {
    const opening = await openPdf(props.file)
    if (mine !== round) return void opening.destroy()
    task = opening
    const opened = await opening.promise
    if (mine !== round) return
    doc = opened
    count.value = opened.numPages
    await draw()
  } catch {
    if (mine !== round) return
    error.value = "This PDF can't be shown. It may be damaged or password-protected."
    busy.value = false
  }
}
function setZoom(by: number) {
  zoom.value += by
  draw()
}
watch(() => props.file, load, { immediate: true, flush: 'post' })
onBeforeUnmount(close)
</script>

<template>
  <div class="pdf">
    <div class="pdf-bar">
      <span role="status"><template v-if="busy"><LoaderCircle class="spin" /> Opening…</template><template v-else-if="count">{{ count }} {{ count === 1 ? 'page' : 'pages' }}</template></span>
      <slot />
      <button type="button" class="icon-btn" aria-label="Smaller" title="Smaller" :disabled="!count || zoom === 0" @click="setZoom(-1)"><ZoomOut /></button>
      <button type="button" class="icon-btn" aria-label="Larger" title="Larger" :disabled="!count || zoom === ZOOMS.length - 1" @click="setZoom(1)"><ZoomIn /></button>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div ref="pages" class="pdf-pages" tabindex="0" aria-label="Document pages" />
  </div>
</template>
