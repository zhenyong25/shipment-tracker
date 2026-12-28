<script setup lang="ts">
import { CloudUpload, FolderOpen, Search, SearchX } from '@lucide/vue'
import { computed, ref } from 'vue'
import FileList from '../components/FileList.vue'
import { FILE_GROUPS, FILE_KINDS, type FileGroup } from '../lib/files'
import { customer } from '../lib/job'
import { useJobStore } from '../stores/jobs'

const store = useJobStore()
const search = ref('')
const group = ref<'' | FileGroup>('')

/** Every stored PDF, newest first. */
const all = computed(() => store.sorted.flatMap((job) => (job.files ?? []).map((file) => ({ job, file }))).sort((a, b) => b.file.date.localeCompare(a.file.date)))
const found = computed(() => {
  const q = search.value.trim().toLowerCase()
  return all.value.filter(({ job, file }) =>
    [job.jobNo, customer(job), file.by, job.fields.mblNo, job.fields.bookingNo, file.name, file.refNo, FILE_KINDS[file.kind].label].some((v) => v?.toLowerCase().includes(q)))
})
const shown = computed(() => found.value.filter(({ file }) => !group.value || FILE_KINDS[file.kind].group === group.value))
const groups = computed(() => [
  { id: '' as const, label: 'All', count: found.value.length },
  ...(Object.keys(FILE_GROUPS) as FileGroup[]).map((id) => ({ id, label: FILE_GROUPS[id].label, count: found.value.filter(({ file }) => FILE_KINDS[file.kind].group === id).length })),
])
</script>

<template>
  <div class="head"><div><h1>Documents</h1><p class="muted">Every PDF that has been saved, from all jobs.</p></div><RouterLink to="/upload" class="btn"><CloudUpload />Upload</RouterLink></div>
  <div v-if="!all.length" class="empty"><span class="tile big"><FolderOpen /></span><h2>No PDFs yet</h2><p>PDFs you upload are kept here, so you can view or download them later.</p><RouterLink to="/upload" class="btn primary"><CloudUpload />Upload documents</RouterLink></div>
  <template v-else>
    <label>Search <span class="with-icon"><Search /><input v-model="search" type="search" placeholder="Job, customer, BL, invoice number, file name or who uploaded it" /></span></label>
    <div class="chips" role="group" aria-label="Kind of document">
      <button v-for="g in groups" :key="g.id" type="button" :aria-pressed="group === g.id" @click="group = g.id">{{ g.label }} <span>{{ g.count }}</span></button>
    </div>
    <FileList v-if="shown.length" :entries="shown" show-job />
    <div v-else class="empty"><span class="tile"><SearchX /></span><h2>No matches</h2><p>Try fewer words, or choose All.</p></div>
  </template>
</template>
