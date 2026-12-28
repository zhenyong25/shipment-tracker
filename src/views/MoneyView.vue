<script setup lang="ts">
import PlaceName from '../components/PlaceName.vue'
import {
  ArrowDown, ArrowDownToLine, ArrowRight, ArrowUp, ArrowUpFromLine, BadgeCheck, ChartNoAxesColumn, CircleDollarSign, Coins, HandCoins, Layers, Percent, ReceiptText, TrendingDown, TrendingUp, TriangleAlert, Truck, Undo2, Wallet,
} from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '../components/EmptyState.vue'
import { TYPE_ICONS } from '../lib/icons'
import { formatDate, money, sum, toDateString, type Job } from '../lib/job'
import { kindOf, KINDS, type JobKind } from '../lib/jobKinds'
import { JOB_TYPES } from '../lib/jobTypes'
import { billStep, breakdown, daysSince, isReadyToBill, moneyOf, monthBefore, monthName, percent, summary, toPay, type GroupBy, type JobMoney, type ToPay } from '../lib/money'
import { useJobStore } from '../stores/jobs'

const store = useJobStore()
const route = useRoute()
const router = useRouter()
const choose = (query: Record<string, string | undefined>) => router.replace({ query: { ...route.query, ...query } })

// The choices live in the address, so a view can be bookmarked.
const kind = computed(() => KINDS.find((k) => k === route.query.show))
const thisMonth = toDateString(new Date()).slice(0, 7)
const month = computed(() => (/^\d{4}-\d{2}$|^all$/.test(String(route.query.month)) ? String(route.query.month) : thisMonth))
const by = computed<GroupBy>(() => (['carrier', 'lane'].includes(String(route.query.by)) ? (route.query.by as GroupBy) : 'customer'))

const everything = computed(() => store.sorted.map(moneyOf))
const count = (k?: JobKind) => store.jobs.filter((j) => !k || kindOf(j) === k).length
const pills = computed(() => [
  { id: undefined, label: 'All', icon: Layers }, { id: 'import' as const, label: 'Imports', icon: ArrowDownToLine },
  { id: 'export' as const, label: 'Exports', icon: ArrowUpFromLine }, { id: 'other' as const, label: 'Transport and warehouse', icon: Truck },
].filter((p) => p.id !== 'other' || count('other') || kind.value === 'other'))

const inKind = computed(() => everything.value.filter((r) => !kind.value || kindOf(r.job) === kind.value))
const months = computed(() => [...new Set([thisMonth, month.value, ...everything.value.map((r) => r.date.slice(0, 7))])].filter((m) => m !== 'all').sort().reverse())
const inMonth = (m: string) => inKind.value.filter((r) => m === 'all' || r.date.startsWith(m))
const rows = computed(() => inMonth(month.value))
const now = computed(() => summary(rows.value))
const before = computed(() => (month.value === 'all' ? undefined : summary(inMonth(monthBefore(month.value)))))
const beforeName = computed(() => (month.value === 'all' ? '' : monthName(monthBefore(month.value))))

const tiles = computed(() => {
  const [n, b] = [now.value, before.value]
  const tile = (label: string, icon: typeof Coins, value: string, a: number | null, z: number | null | undefined, show: (v: number) => string, points = false) => {
    if (!b) return { label, icon, value, then: '', change: '', up: false }
    if (!b.jobs || z == null) return { label, icon, value, then: `Nothing in ${beforeName.value}`, change: '', up: false }
    const change = a === null ? '' : points ? `${Math.abs(a - z).toFixed(1)} points` : z ? `${Math.abs(((a - z) / z) * 100).toFixed(0)}%` : ''
    return { label, icon, value, then: `${show(z)} in ${beforeName.value}`, change: a === z ? '' : change, up: (a ?? 0) > z }
  }
  const rm = (v: number) => `RM ${money(v)}`
  return [
    tile('Revenue', Coins, rm(n.selling), n.selling, b?.selling, rm),
    tile('Cost', Wallet, rm(n.cost), n.cost, b?.cost, rm),
    tile(n.profit < 0 ? 'Loss' : 'Profit', n.profit < 0 ? TrendingDown : TrendingUp, rm(n.profit), n.profit, b?.profit, rm),
    tile('Average margin', Percent, percent(n.margin), n.margin, b?.margin, percent, true),
  ]
})
const unpriced = computed(() => rows.value.filter((r) => r.state === 'unpriced'))
const noRate = computed(() => rows.value.filter((r) => r.state === 'rate'))

// --- To do: always every month, because an old invoice matters more than a new one ---
const LIMIT = 5
const allBills = ref(false)
const allPays = ref(false)
const bills = computed(() => inKind.value.filter((r) => isReadyToBill(r.job)).sort((a, b) => a.date.localeCompare(b.date)))
const pays = computed(() => toPay(inKind.value.map((r) => r.job)))
const age = (date: string) => { const d = daysSince(date); return d > 1 ? `${d} days ago` : d === 1 ? 'Yesterday' : d === 0 ? 'Today' : formatDate(date) }

const done = ref<{ list: 'bill' | 'pay'; text: string; undo: () => Promise<void> }>()
async function save(id: string, change: (job: Job) => void) {
  try {
    await store.update(id, change)
    store.problem = ''
    return true
  } catch (e) {
    store.problem = `Not saved. ${(e as Error).message}`
    return false
  }
}
async function markBilled({ job }: JobMoney) {
  const step = billStep(job)
  if (await save(job.id, (j) => { j.steps[step] ??= toDateString(new Date()) })) done.value = { list: 'bill', text: `${job.jobNo} is marked as billed.`, undo: async () => { await save(job.id, (j) => { delete j.steps[step] }) } }
}
async function markPaid({ job, invoice }: ToPay) {
  const set = (paidOn?: string) => save(job.id, (j) => {
    const found = j.invoices.find((i) => i.invoiceNo === invoice.invoiceNo)
    if (!found) throw new Error('Someone else removed this invoice.')
    if (paidOn) found.paidOn = paidOn
    else delete found.paidOn
  })
  if (await set(toDateString(new Date()))) done.value = { list: 'pay', text: `${invoice.invoiceNo} is marked as paid.`, undo: async () => { await set() } }
}
async function undo() {
  const last = done.value
  done.value = undefined
  await last?.undo()
}

// --- Where the profit comes from ---
const GROUPS: { id: GroupBy; label: string }[] = [{ id: 'customer', label: 'Customer' }, { id: 'carrier', label: 'Carrier' }, { id: 'lane', label: 'Lane' }]
const TOP = 8
const allGroups = ref(false)
const groups = computed(() => breakdown(rows.value, by.value))
const shownGroups = computed(() => (allGroups.value ? groups.value : groups.value.slice(0, TOP)))
/** Bars start from zero, which moves to the right when something made a loss. */
const scale = computed(() => {
  const low = Math.min(0, ...groups.value.map((g) => g.profit))
  const high = Math.max(0, ...groups.value.map((g) => g.profit))
  const at = (v: number) => ((v - low) / (high - low || 1)) * 100
  return { zero: at(0), bar: (v: number) => ({ left: `${at(Math.min(0, v))}%`, width: `${Math.max(0.6, Math.abs(at(v) - at(0)))}%` }) }
})

// --- Every job ---
type Column = 'job' | 'customer' | 'date' | 'selling' | 'cost' | 'profit' | 'margin'
const COLUMNS: { id: Column; label: string; num?: boolean }[] = [
  { id: 'job', label: 'Job' }, { id: 'customer', label: 'Customer' }, { id: 'date', label: 'ETA / ETD' },
  { id: 'selling', label: 'Selling', num: true }, { id: 'cost', label: 'Cost', num: true }, { id: 'profit', label: 'Profit', num: true }, { id: 'margin', label: 'Margin', num: true },
]
const sort = computed<Column>(() => COLUMNS.find((c) => c.id === route.query.sort)?.id ?? 'profit')
const up = computed(() => route.query.dir === 'up')
const sortBy = (id: Column) => {
  const isNumber = COLUMNS.find((c) => c.id === id)!.num || id === 'date'
  choose({ sort: id, dir: (sort.value === id ? !up.value : !isNumber) ? 'up' : 'down' })
}
const table = computed(() => {
  const value = (r: JobMoney) => (sort.value === 'job' ? r.job.jobNo : r[sort.value])
  return rows.value.filter((r) => r.state !== 'empty').sort((a, b) => {
    const [x, y] = [value(a), value(b)]
    if (x === null || y === null || x === '' || y === '') return Number(x === null || x === '') - Number(y === null || y === '') // Unknown ones go last either way.
    const order = typeof x === 'number' ? x - (y as number) : x.localeCompare(String(y), undefined, { numeric: true })
    return up.value ? order : -order
  })
})
const empty = computed(() => rows.value.filter((r) => r.state === 'empty').length)
</script>

<template>
  <div class="head">
    <div><h1>Money</h1><p class="muted">In RM. A job counts in the month of its ETA for imports, or its ETD for exports.</p></div>
    <RouterLink to="/customers" class="btn"><HandCoins />Who owes us</RouterLink>
    <label v-if="store.jobs.length" class="month">Month
      <select :value="month" @change="choose({ month: ($event.target as HTMLSelectElement).value })"><option v-for="m in months" :key="m" :value="m">{{ monthName(m) }}</option><option value="all">All months</option></select>
    </label>
  </div>
  <EmptyState v-if="!store.jobs.length" />
  <template v-else>
    <div class="kinds" role="group" aria-label="Kind of job">
      <button v-for="p in pills" :key="p.label" type="button" :class="p.id" :aria-pressed="kind === p.id" @click="choose({ show: p.id })"><component :is="p.icon" />{{ p.label }} <span>{{ count(p.id) }}</span></button>
    </div>

    <dl class="tiles">
      <div v-for="(t, i) in tiles" :key="i"><dt><component :is="t.icon" />{{ t.label }}</dt>
        <dd :class="{ loss: t.label === 'Loss' }">{{ t.value }}</dd>
        <dd v-if="t.then" class="then"><span v-if="t.change" class="change"><component :is="t.up ? ArrowUp : ArrowDown" :aria-label="t.up ? 'Up' : 'Down'" />{{ t.change }}</span>{{ t.then }}</dd></div>
    </dl>
    <p class="muted counted">{{ now.jobs }} {{ now.jobs === 1 ? 'job has' : 'jobs have' }} selling prices. RM {{ money(now.billed) }} of the revenue is billed.</p>
    <p v-if="unpriced.length" class="notice warn"><TriangleAlert /> <strong>{{ unpriced.length }} {{ unpriced.length === 1 ? 'job has costs but no selling price' : 'jobs have costs but no selling price' }}</strong> (RM {{ money(sum(unpriced.map((r) => r.cost ?? 0))) }}), so not counted above:
      <template v-for="(r, i) in unpriced.slice(0, LIMIT)" :key="r.job.id">{{ i ? ', ' : '' }}<RouterLink :to="`/jobs/${r.job.id}?tab=costing`">{{ r.job.jobNo }}</RouterLink></template><template v-if="unpriced.length > LIMIT"> and {{ unpriced.length - LIMIT }} more</template></p>
    <p v-if="noRate.length" class="notice warn"><TriangleAlert /> <strong>{{ noRate.length }} {{ noRate.length === 1 ? 'job needs' : 'jobs need' }} a USD rate</strong>, so not counted above:
      <template v-for="(r, i) in noRate.slice(0, LIMIT)" :key="r.job.id">{{ i ? ', ' : '' }}<RouterLink :to="`/jobs/${r.job.id}?tab=costing`">{{ r.job.jobNo }}</RouterLink></template><template v-if="noRate.length > LIMIT"> and {{ noRate.length - LIMIT }} more</template></p>

    <div class="todo">
      <section class="panel">
        <div class="todo-head"><h2><ReceiptText />To bill</h2><strong>{{ bills.length }}</strong></div>
        <p class="muted">Jobs that are done, from every month. Oldest first.</p>
        <p v-if="done?.list === 'bill'" class="notice did" role="status">{{ done.text }} <button type="button" class="btn small" @click="undo"><Undo2 />Undo</button></p>
        <p v-if="!bills.length" class="clear"><BadgeCheck />Nothing waiting to be billed.</p>
        <ul v-else>
          <li v-for="r in allBills ? bills : bills.slice(0, LIMIT)" :key="r.job.id">
            <span class="fill"><RouterLink :to="`/jobs/${r.job.id}?tab=costing`" class="ref">{{ r.job.jobNo }}</RouterLink><small>{{ r.customer || 'Customer not set' }} · {{ formatDate(r.date) }}</small></span>
            <span class="sum">{{ r.selling ? `RM ${money(r.selling)}` : r.selling === null ? 'No USD rate' : 'No price yet' }}</span>
            <button type="button" class="btn small" :aria-label="`Mark ${r.job.jobNo} as billed`" @click="markBilled(r)">Mark billed</button>
          </li>
        </ul>
        <button v-if="bills.length > LIMIT" type="button" class="btn small" @click="allBills = !allBills">{{ allBills ? 'Show fewer' : `Show all ${bills.length}` }}</button>
      </section>
      <section class="panel">
        <div class="todo-head"><h2><Wallet />To pay suppliers</h2><strong>RM {{ money(sum(pays.map((p) => p.total))) }}</strong></div>
        <p class="muted">Supplier invoices from every month. Oldest first.</p>
        <p v-if="done?.list === 'pay'" class="notice did" role="status">{{ done.text }} <button type="button" class="btn small" @click="undo"><Undo2 />Undo</button></p>
        <p v-if="!pays.length" class="clear"><BadgeCheck />No supplier invoices to pay.</p>
        <ul v-else>
          <li v-for="p in allPays ? pays : pays.slice(0, LIMIT)" :key="p.job.id + p.invoice.invoiceNo">
            <span class="fill"><strong>{{ p.invoice.supplier || 'Supplier not set' }}</strong><small>{{ p.invoice.invoiceNo }} · <RouterLink :to="`/jobs/${p.job.id}?tab=costing`">{{ p.job.jobNo }}</RouterLink></small></span>
            <span class="sum">RM {{ money(p.total) }}<small v-if="p.invoice.date" :title="formatDate(p.invoice.date)">{{ age(p.invoice.date) }}</small></span>
            <button type="button" class="btn small" :aria-label="`Mark invoice ${p.invoice.invoiceNo} as paid`" @click="markPaid(p)">Mark paid</button>
          </li>
        </ul>
        <button v-if="pays.length > LIMIT" type="button" class="btn small" @click="allPays = !allPays">{{ allPays ? 'Show fewer' : `Show all ${pays.length}` }}</button>
      </section>
    </div>

    <section class="panel">
      <div class="head">
        <h2><ChartNoAxesColumn />Where the profit comes from</h2>
        <div class="chips" role="group" aria-label="Group by"><button v-for="g in GROUPS" :key="g.id" type="button" :aria-pressed="by === g.id" @click="choose({ by: g.id })">{{ g.label }}</button></div>
      </div>
      <p v-if="!groups.length" class="muted">Shows once a job in this period has selling prices.</p>
      <table v-else class="bars">
        <thead><tr><th>{{ GROUPS.find((g) => g.id === by)!.label }}</th><th aria-hidden="true"></th><th class="num">Profit</th><th class="num">Margin</th></tr></thead>
        <tbody>
          <tr v-for="g in shownGroups" :key="g.name" :title="`${g.name}: revenue RM ${money(g.selling)}, cost RM ${money(g.cost)}`">
            <th scope="row"><template v-if="by === 'lane' && g.name.includes(' → ')"><template v-for="(place, i) in g.name.split(' → ')" :key="i">{{ i ? ' → ' : '' }}<PlaceName :place="place" :name="place" /></template></template><template v-else>{{ g.name }}</template><small>{{ g.jobs }} {{ g.jobs === 1 ? 'job' : 'jobs' }} · RM {{ money(g.selling) }} revenue</small></th>
            <td class="bar-track" aria-hidden="true"><span><i class="zero" :style="{ left: `${scale.zero}%` }"></i><i class="bar" :class="{ minus: g.profit < 0 }" :style="scale.bar(g.profit)"></i></span></td>
            <td class="num" :class="{ loss: g.profit < 0 }">RM {{ money(g.profit) }}</td>
            <td class="num">{{ percent(g.margin) }}</td>
          </tr>
        </tbody>
      </table>
      <button v-if="groups.length > TOP" type="button" class="btn small after" @click="allGroups = !allGroups">{{ allGroups ? 'Show fewer' : `Show all ${groups.length}` }}</button>
    </section>

    <section>
      <div class="head by-job">
        <h2><CircleDollarSign />Profit by job</h2>
        <label class="phone-sort">Sort by <select :value="sort" @change="sortBy(($event.target as HTMLSelectElement).value as Column)"><option v-for="c in COLUMNS" :key="c.id" :value="c.id">{{ c.label }}</option></select></label>
      </div>
      <div v-if="!table.length" class="empty"><span class="tile"><CircleDollarSign /></span><h2>No costs or prices in this period</h2><p>Enter them on a job's Costing tab, or choose another month.</p><button v-if="month !== 'all'" type="button" class="btn" @click="choose({ month: 'all' })">Show all months <ArrowRight /></button></div>
      <template v-else>
        <div class="scroll"><table class="list money-list">
          <thead><tr><th v-for="c in COLUMNS" :key="c.id" :class="{ num: c.num }" :aria-sort="sort === c.id ? (up ? 'ascending' : 'descending') : undefined">
            <button type="button" @click="sortBy(c.id)">{{ c.label }}<component :is="up ? ArrowUp : ArrowDown" :class="{ off: sort !== c.id }" /></button></th></tr></thead>
          <tbody>
            <tr v-for="r in table" :key="r.job.id">
              <td><span class="job-cell"><span class="tile" :class="kindOf(r.job)"><component :is="TYPE_ICONS[r.job.type]" /></span><span><RouterLink :to="`/jobs/${r.job.id}?tab=costing`" class="ref">{{ r.job.jobNo }}</RouterLink><small>{{ JOB_TYPES[r.job.type].label }}</small></span></span></td>
              <td data-label="Customer">{{ r.customer || 'Not set' }}</td>
              <td data-label="ETA / ETD">{{ formatDate(r.date) }}</td>
              <td data-label="Selling" class="num">{{ r.selling === null ? 'Not known' : r.selling ? money(r.selling) : 'No price yet' }}<small v-if="r.job.fxRate">USD at {{ r.job.fxRate }}</small></td>
              <td data-label="Cost" class="num">{{ r.cost === null ? 'Not known' : money(r.cost) }}<small v-if="r.estimated">{{ money(r.estimated) }} planned</small></td>
              <td data-label="Profit" class="num"><strong v-if="r.profit !== null" :class="r.profit < 0 ? 'loss' : 'gain'">{{ money(r.profit) }}</strong><span v-else class="unknown">{{ r.state === 'rate' ? 'Needs a USD rate' : 'Needs a price' }}</span></td>
              <td data-label="Margin" class="num">{{ r.margin === null ? '' : percent(r.margin) }}</td>
            </tr>
          </tbody>
        </table></div>
        <p v-if="empty" class="muted after">{{ empty }} more {{ empty === 1 ? 'job has' : 'jobs have' }} no costs or prices yet.</p>
      </template>
    </section>
  </template>
</template>
