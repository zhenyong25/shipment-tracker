<script setup lang="ts">
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, CalendarCheck2, CalendarClock, Check, Hourglass, PartyPopper, Plus, ReceiptText, TriangleAlert, type LucideIcon } from '@lucide/vue'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '../components/EmptyState.vue'
import UndoBar from '../components/UndoBar.vue'
import { isShared } from '../config'
import { TYPE_ICONS } from '../lib/icons'
import { customer } from '../lib/job'
import { kindOf } from '../lib/jobKinds'
import { useOneClick } from '../lib/oneClick'
import { todayRows, week, type Task, type TaskKind, type TodayRow } from '../lib/today'
import { useJobStore } from '../stores/jobs'
import { useSessionStore } from '../stores/session'

const store = useJobStore()
const route = useRoute()
const router = useRouter()
const session = isShared ? useSessionStore() : undefined
const { last, run } = useOneClick(store)

/** Moves on, so that a screen left open overnight shows the new day. */
const now = ref(new Date())
const clock = window.setInterval(() => (now.value = new Date()), 60_000)
onBeforeUnmount(() => clearInterval(clock))

const KINDS: { id: TaskKind; label: string; icon: LucideIcon }[] = [
  { id: 'free', label: 'Free time running out', icon: Hourglass },
  { id: 'late', label: 'Steps due or late', icon: TriangleAlert },
  { id: 'arriving', label: 'Arriving this week', icon: CalendarClock },
  { id: 'bill', label: 'Ready to bill', icon: ReceiptText },
]
const icons = Object.fromEntries(KINDS.map((k) => [k.id, k.icon])) as Record<TaskKind, LucideIcon>
const kind = computed(() => KINDS.find((k) => k.id === route.query.show)?.id)
const choose = (id?: TaskKind) => router.replace({ query: { show: id } })

const all = computed(() => todayRows(store.jobs, now.value))
const rows = computed(() => (kind.value ? todayRows(store.jobs, now.value, kind.value) : all.value))
const count = (id: TaskKind) => all.value.filter((r) => r.tasks.some((t) => t.kind === id)).length
const days = computed(() => week(store.jobs, now.value))

const LIMIT = 20
const more = ref(false)
const greeting = computed(() => {
  const h = now.value.getHours()
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  return session?.name ? `${part}, ${session.name.split(' ')[0]}` : part
})
const dayName = (d: Date, i: number) => (i === 0 ? 'Today' : d.toLocaleDateString('en-MY', { weekday: 'short' }))
const link = ({ job }: TodayRow, { kind: k, tab }: Task) => `/jobs/${job.id}${tab ? `?tab=${tab}` : k === 'free' || k === 'arriving' ? '?tab=documents' : k === 'bill' ? '?tab=costing' : ''}`
</script>

<template>
  <div class="head">
    <div><h1>{{ greeting }}</h1><p class="muted">{{ now.toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'long' }) }}<template v-if="store.jobs.length"> · {{ all.length ? `${all.length} ${all.length === 1 ? 'job needs' : 'jobs need'} someone` : 'nothing is waiting' }}</template></p></div>
    <RouterLink v-if="store.jobs.length" to="/jobs/new" class="btn"><Plus />New job</RouterLink>
  </div>
  <EmptyState v-if="!store.jobs.length" />
  <template v-else>
    <div class="today-kinds" role="group" aria-label="Show only">
      <button v-for="k in KINDS" :key="k.id" type="button" :class="[`is-${k.id}`, { none: !count(k.id) }]" :aria-pressed="kind === k.id" @click="choose(kind === k.id ? undefined : k.id)">
        <component :is="k.icon" /><strong>{{ count(k.id) }}</strong><span>{{ k.label }}</span>
      </button>
    </div>

    <section class="panel today-list">
      <h2><CalendarCheck2 />{{ kind ? KINDS.find((k) => k.id === kind)!.label : 'Do next' }}</h2>
      <UndoBar :last="last" />
      <p v-if="!rows.length" class="today-clear"><PartyPopper />{{ kind ? 'Nothing here right now.' : 'All clear. Nothing needs you right now.' }}</p>
      <ul v-else>
        <li v-for="r in more ? rows : rows.slice(0, LIMIT)" :key="r.job.id" :class="`tone-${r.tasks[0]!.tone}`">
          <span class="tile" :class="kindOf(r.job)"><component :is="TYPE_ICONS[r.job.type]" /></span>
          <div class="fill">
            <RouterLink :to="link(r, r.tasks[0]!)" class="today-what"><component :is="icons[r.tasks[0]!.kind]" />{{ r.tasks[0]!.text }}</RouterLink>
            <small><strong>{{ r.job.jobNo }}</strong> · {{ customer(r.job) || 'Customer not set' }}<template v-if="r.tasks.length > 1"> · Also: {{ r.tasks.slice(1).map((t) => t.text).join(', ') }}</template></small>
          </div>
          <button v-if="r.tasks[0]!.action" type="button" class="btn small" :aria-label="`${r.tasks[0]!.action!.label}, job ${r.job.jobNo}`" @click="run([r.job.id], r.tasks[0]!.action!)"><Check />{{ r.tasks[0]!.action!.label }}</button>
          <RouterLink v-else :to="link(r, r.tasks[0]!)" class="btn small">Open<ArrowRight /></RouterLink>
        </li>
      </ul>
      <button v-if="rows.length > LIMIT" type="button" class="btn small after" @click="more = !more">{{ more ? 'Show fewer' : `Show all ${rows.length}` }}</button>
    </section>

    <section class="panel">
      <h2><CalendarClock />Next 7 days</h2>
      <ol class="week">
        <li v-for="(d, i) in days" :key="d.date" :class="{ quiet: !d.arrivals.length && !d.departures.length }">
          <p><strong>{{ dayName(d.day, i) }}</strong> {{ d.day.getDate() }}</p>
          <RouterLink v-for="j in d.arrivals" :key="j.id" :to="`/jobs/${j.id}`" class="import" :title="`${j.jobNo} arrives`"><ArrowDownToLine aria-label="Arrives" />{{ j.jobNo }}</RouterLink>
          <RouterLink v-for="j in d.departures" :key="j.id" :to="`/jobs/${j.id}`" class="export" :title="`${j.jobNo} leaves`"><ArrowUpFromLine aria-label="Leaves" />{{ j.jobNo }}</RouterLink>
        </li>
      </ol>
      <p class="week-key"><span class="import"><ArrowDownToLine />Import arrives</span><span class="export"><ArrowUpFromLine />Export leaves</span></p>
    </section>
  </template>
</template>
