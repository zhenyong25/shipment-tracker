<script setup lang="ts">
import { ChevronRight, Search, SearchX, X } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { TYPE_ICONS } from '../lib/icons'
import { customer, progressLabel } from '../lib/job'
import { kindOf } from '../lib/jobKinds'
import { findJobs, searching } from '../lib/search'
import { useJobStore } from '../stores/jobs'

/** Finds a job from any page, with the mouse or only the keyboard. */
const store = useJobStore()
const router = useRouter()
const dialog = ref<HTMLDialogElement>()
const input = ref<HTMLInputElement>()
const query = ref('')
const at = ref(0)
const hits = computed(() => findJobs(store.sorted, query.value))
watch(query, () => (at.value = 0))
watch(searching, (open) => {
  if (!open) return dialog.value?.close()
  query.value = ''
  at.value = 0
  dialog.value?.showModal()
  nextTick(() => input.value?.focus())
}, { flush: 'post' })

const close = () => { searching.value = false }
function go(id?: string) {
  if (!id) return
  close()
  router.push(`/jobs/${id}`)
}
const move = (by: number) => { at.value = Math.min(hits.value.length - 1, Math.max(0, at.value + by)) }

function shortcut(e: KeyboardEvent) {
  const typing = (e.target as HTMLElement).closest?.('input, textarea, select, dialog')
  if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey)) {
    if (document.querySelector('dialog[open]') && !searching.value) return
    e.preventDefault()
    searching.value = true
  }
}
onMounted(() => document.addEventListener('keydown', shortcut))
onBeforeUnmount(() => { document.removeEventListener('keydown', shortcut); close() })
</script>

<template>
  <dialog ref="dialog" class="dialog finder" aria-label="Find a job" @cancel.prevent="close" @click.self="close">
    <div v-if="searching" class="finder-in">
      <div class="finder-box"><Search /><input ref="input" v-model="query" type="text" role="combobox" aria-expanded="true" aria-controls="finder-hits" :aria-activedescendant="hits[at] && `hit-${hits[at]!.job.id}`" aria-label="Find a job" placeholder="Job, container, BL, booking, customer or vessel" autocomplete="off"
        @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="go(hits[at]?.job.id)" />
        <button type="button" class="icon-btn" aria-label="Close" title="Close" @click="close"><X /></button></div>
      <p v-if="!query && hits.length" class="finder-title">Changed last</p>
      <ul v-if="hits.length" id="finder-hits" role="listbox" aria-label="Jobs">
        <li v-for="(h, i) in hits" :id="`hit-${h.job.id}`" :key="h.job.id" role="option" :aria-selected="i === at" @mousemove="at = i" @click="go(h.job.id)">
          <span class="tile" :class="kindOf(h.job)"><component :is="TYPE_ICONS[h.job.type]" /></span>
          <span class="fill"><strong>{{ h.job.jobNo }}</strong><small>{{ h.where || customer(h.job) || 'Customer not set' }}</small></span>
          <span class="badge">{{ progressLabel(h.job) }}</span><ChevronRight />
        </li>
      </ul>
      <p v-else class="finder-none" role="status"><SearchX />No job has this. Try fewer letters.</p>
    </div>
  </dialog>
</template>
