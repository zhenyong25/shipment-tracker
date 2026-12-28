<script setup lang="ts">
import { ArrowLeft, Building2, Plus, Search } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import RecordsGate from '../components/RecordsGate.vue'
import { accounts, BUCKETS } from '../lib/customers'
import { money, sum } from '../lib/job'
import { useJobStore } from '../stores/jobs'
import { useRecordStore } from '../stores/records'

const jobs = useJobStore()
const records = useRecordStore()
const router = useRouter()
const search = ref('')
const all = computed(() => accounts(jobs.jobs, records.list('customer')))
const shown = computed(() => all.value.filter((a) => a.name.toLowerCase().includes(search.value.trim().toLowerCase())))
const owed = computed(() => sum(all.value.map((a) => a.owed)))
const tiles = computed(() => BUCKETS.map((label, i) => ({ label, value: sum(all.value.map((a) => a.buckets[i]!)) })))
const link = (name: string) => `/customers/${encodeURIComponent(name)}`
const name = ref('')
const add = () => { if (name.value.trim()) router.push(link(name.value.trim())) }
</script>

<template>
  <RouterLink to="/money" class="back"><ArrowLeft />Money</RouterLink>
  <div class="head"><div><h1>Customers</h1><p class="muted">Who owes what, and for how long. Counted from the day each job was billed, in RM.</p></div></div>
  <RecordsGate>
    <dl class="tiles aging-tiles"><div><dt>Owed to us</dt><dd>RM {{ money(owed) }}</dd></div>
      <div v-for="(t, i) in tiles" :key="t.label"><dt>{{ t.label }}</dt><dd :class="{ loss: i === 3 && t.value }">RM {{ money(t.value) }}</dd></div></dl>
    <div class="filters"><label class="grow">Search <span class="with-icon"><Search /><input v-model="search" type="search" placeholder="Customer" /></span></label></div>
    <div v-if="!shown.length" class="empty"><span class="tile"><Building2 /></span><h2>{{ all.length ? 'No matches' : 'No customers yet' }}</h2><p>{{ all.length ? 'Try fewer letters.' : 'They appear here once a job says who to bill.' }}</p></div>
    <table v-else class="list record-list">
      <thead><tr><th>Customer</th><th class="num">Owes</th><th class="num">Overdue</th><th v-for="b in BUCKETS" :key="b" class="num aging">{{ b }}</th><th class="num">Limit</th></tr></thead>
      <tbody>
        <tr v-for="a in shown" :key="a.name">
          <td><RouterLink :to="link(a.name)" class="ref">{{ a.name }}</RouterLink><small>{{ a.jobs.length }} {{ a.jobs.length === 1 ? 'job' : 'jobs' }}{{ a.unknown.length ? `, ${a.unknown.length} billed without a known amount` : '' }}</small></td>
          <td data-label="Owes" class="num">{{ money(a.owed) }}</td>
          <td data-label="Overdue" class="num" :class="{ loss: a.overdue }">{{ money(a.overdue) }}</td>
          <td v-for="(b, i) in a.buckets" :key="i" :data-label="BUCKETS[i]" class="num aging" :class="{ nil: !b }">{{ b ? money(b) : '–' }}</td>
          <td data-label="Limit" class="num"><span v-if="a.over" class="badge late">Over by {{ money(a.over) }}</span><template v-else>{{ a.info?.limit === undefined ? 'None' : money(a.info.limit) }}</template></td>
        </tr>
      </tbody>
    </table>
    <form class="markup after" @submit.prevent="add"><label>New customer <input v-model="name" class="new-name" maxlength="200" placeholder="Company name" /></label><button class="btn" :disabled="!name.trim()"><Plus />Add</button></form>
  </RecordsGate>
</template>
