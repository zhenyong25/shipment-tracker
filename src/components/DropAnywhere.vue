<script setup lang="ts">
import { CloudUpload } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { dropped } from '../lib/dropped'
import { useJobStore } from '../stores/jobs'

/** Takes files that are dropped on any page to the upload page. On a job's page, they are for that job. */
const store = useJobStore()
const route = useRoute()
const router = useRouter()
const over = ref(false)
const job = computed(() => (route.params.id ? store.byId(String(route.params.id)) : route.path === '/upload' && route.query.job ? store.byId(String(route.query.job)) : undefined))

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
/** A window that is open on top has to be closed first. */
const blocked = () => !!document.querySelector('dialog[open]')
let leaving = 0
function dragOver(e: DragEvent) {
  if (!hasFiles(e)) return
  e.preventDefault() // Otherwise the browser would leave the app to open the file.
  over.value = !blocked()
  // There is no reliable sign that a drag has left the window, but these events stop.
  clearTimeout(leaving)
  leaving = window.setTimeout(() => (over.value = false), 400)
}
function drop(e: DragEvent) {
  if (!hasFiles(e)) return
  e.preventDefault()
  over.value = false
  const files = [...(e.dataTransfer?.files ?? [])]
  if (!files.length || blocked()) return
  const to = job.value?.id
  dropped.value = [...dropped.value, ...files]
  if (route.path !== '/upload') router.push({ path: '/upload', query: { job: to } })
}
onMounted(() => { document.addEventListener('dragover', dragOver); document.addEventListener('drop', drop) })
onBeforeUnmount(() => { document.removeEventListener('dragover', dragOver); document.removeEventListener('drop', drop); clearTimeout(leaving) })
</script>

<template>
  <div v-if="over" class="drop-over" aria-hidden="true">
    <div><span class="tile big"><CloudUpload /></span><strong>Drop to read {{ job ? `for job ${job.jobNo}` : 'and find the right job' }}</strong><span>PDFs, or an email saved as .eml with PDFs attached</span></div>
  </div>
</template>
