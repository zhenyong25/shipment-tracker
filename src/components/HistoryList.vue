<script setup lang="ts">
import { CircleCheckBig, CloudUpload, FileClock, Link2, LoaderCircle, Pencil, Plus, RefreshCw, Trash2 } from '@lucide/vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { dayOf, fetchHistory, headline, linesOf, PAGE, timeOf, type HistoryEntry, type Mark } from '../lib/history'
import { initials } from '../lib/initials'
import { useJobStore } from '../stores/jobs'

/** Who did what, newest first: for one job, or for everything. */
const props = defineProps<{ jobId?: string; userId?: string; jobNo?: string; /** Loads again when this changes. */ version?: string }>()
const store = useJobStore()
const SHORT = 6
const ICONS: Record<Mark, typeof Plus> = { add: Plus, edit: Pencil, delete: Trash2, upload: CloudUpload, done: CircleCheckBig, share: Link2 }

const entries = ref<HistoryEntry[]>([])
const more = ref(false)
const busy = ref(false)
const loaded = ref(false)
const error = ref('')
const open = ref(new Set<number>())
let round = 0

async function load(next = false) {
  const mine = ++round
  busy.value = true
  error.value = ''
  try {
    const found = await fetchHistory({ jobId: props.jobId, userId: props.userId, jobNo: props.jobNo, before: next ? entries.value.at(-1)?.id : undefined })
    if (mine !== round) return
    entries.value = next ? [...entries.value, ...found] : found
    more.value = found.length === PAGE
    loaded.value = true
  } catch (e) {
    if (mine === round) error.value = (e as Error).message
  } finally {
    if (mine === round) busy.value = false
  }
}
let timer = 0
watch(() => [props.jobId, props.userId, props.jobNo, props.version], (_, old) => {
  clearTimeout(timer)
  timer = window.setTimeout(load, old ? 300 : 0) // Waits until someone stops typing.
}, { immediate: true })
onBeforeUnmount(() => { clearTimeout(timer); round++ })

const days = computed(() => {
  const list: { day: string; entries: { e: HistoryEntry; lines: ReturnType<typeof linesOf> }[] }[] = []
  for (const e of entries.value) {
    const day = dayOf(e.at)
    if (list.at(-1)?.day !== day) list.push({ day, entries: [] })
    list.at(-1)!.entries.push({ e, lines: linesOf(e) })
  }
  return list
})
</script>

<template>
  <p v-if="error" class="error" role="alert">{{ error }} <button type="button" class="btn small" @click="load()"><RefreshCw />Try again</button></p>
  <p v-if="!loaded && !error" class="muted" role="status"><LoaderCircle class="spin" /> Loading the history…</p>
  <div v-else-if="loaded && !entries.length" class="empty"><span class="tile"><FileClock /></span><h2>Nothing here yet</h2><p>Changes show up here with the name of whoever made them.</p></div>
  <section v-for="d in days" :key="d.day" class="trace">
    <h2>{{ d.day }}</h2>
    <ol>
      <li v-for="{ e, lines } in d.entries" :key="e.id" :class="{ gone: e.action === 'deleted' }">
        <span class="avatar" aria-hidden="true">{{ initials(e.user_name) }}</span>
        <div>
          <p><strong>{{ e.user_name }}</strong> {{ headline(e) }}<template v-if="!jobId && e.job_no">{{ ' ' }}<RouterLink v-if="store.byId(e.job_id!)" :to="`/jobs/${e.job_id}`">{{ e.job_no }}</RouterLink><b v-else>{{ e.job_no }}</b></template> <time :datetime="e.at">{{ timeOf(e.at) }}</time></p>
          <ul v-if="lines.length">
            <li v-for="(l, i) in open.has(e.id) ? lines : lines.slice(0, SHORT)" :key="i" :class="`mark-${l.mark}`"><component :is="ICONS[l.mark]" /><span>{{ l.text }}<small v-if="l.detail">{{ l.detail }}</small></span></li>
          </ul>
          <button v-if="lines.length > SHORT && !open.has(e.id)" type="button" class="link" @click="open.add(e.id)">Show {{ lines.length - SHORT }} more</button>
        </div>
      </li>
    </ol>
  </section>
  <p v-if="more"><button type="button" class="btn" :disabled="busy" @click="load(true)"><LoaderCircle v-if="busy" class="spin" />Show older</button></p>
</template>
