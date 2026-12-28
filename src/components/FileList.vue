<script setup lang="ts">
import { Download, Eye, FileText, Trash2 } from '@lucide/vue'
import { ask } from '../lib/confirm'
import { FILE_KINDS, files, fileSize, saveToDevice, viewing, type StoredFile } from '../lib/files'
import { formatDate, type Job } from '../lib/job'
import { removeFile, useJobStore } from '../stores/jobs'

/** Stored PDFs, each with its job when they come from more than one. */
defineProps<{ entries: { job: Job; file: StoredFile }[]; showJob?: boolean }>()
const store = useJobStore()

async function download(file: StoredFile) {
  try {
    saveToDevice(await files.get(file.id), file.name)
  } catch (e) {
    store.problem = `${file.name} was not downloaded. ${(e as Error).message}`
  }
}
async function remove(job: Job, file: StoredFile) {
  if (!(await ask(`Delete ${file.name}?`, "The PDF is deleted for everyone. What it filled in stays in the job. This can't be undone.", 'Delete PDF'))) return
  try {
    await files.remove(file.id)
    await store.update(job.id, (j) => removeFile(j, file.id))
  } catch (e) {
    store.problem = `${file.name} was not deleted. ${(e as Error).message}`
  }
}
</script>

<template>
  <ul class="invoices files">
    <li v-for="{ job, file } in entries" :key="file.id">
      <span class="tile" :class="FILE_KINDS[file.kind].group"><FileText /></span>
      <span class="fill">
        <button type="button" class="link" @click="viewing = file">{{ `${FILE_KINDS[file.kind].label} ${file.refNo}`.trim() }}</button>
        <small><template v-if="showJob"><RouterLink :to="`/jobs/${job.id}?tab=documents`">{{ job.jobNo }}</RouterLink> · </template>{{ file.name }} · {{ fileSize(file.size) }} · {{ formatDate(file.date) }}</small>
      </span>
      <span class="file-tools">
        <button type="button" class="icon-btn" title="View" :aria-label="`View ${file.name}`" @click="viewing = file"><Eye /></button>
        <button type="button" class="icon-btn" title="Download" :aria-label="`Download ${file.name}`" @click="download(file)"><Download /></button>
        <button type="button" class="icon-btn danger" title="Delete" :aria-label="`Delete ${file.name}`" @click="remove(job, file)"><Trash2 /></button>
      </span>
    </li>
  </ul>
</template>
