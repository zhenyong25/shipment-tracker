<script setup lang="ts">
import { ArrowRight, FileSpreadsheet, Plus, Search, Ship } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PlaceName from '../components/PlaceName.vue'
import RecordsGate from '../components/RecordsGate.vue'
import { TYPE_ICONS } from '../lib/icons'
import { formatDate, money } from '../lib/job'
import { JOB_TYPES } from '../lib/jobTypes'
import { isExpired, quoteState, quoteTotals, type Quote } from '../lib/quotes'
import { useJobStore } from '../stores/jobs'
import { useRecordStore } from '../stores/records'

const store = useRecordStore()
const jobs = useJobStore()
const route = useRoute()
const router = useRouter()
const showRates = computed(() => route.query.show === 'rates')
const search = ref('')
const has = (...texts: (string | undefined)[]) => texts.some((t) => t?.toLowerCase().includes(search.value.trim().toLowerCase()))
const quotes = computed(() => store.list('quote').filter((q) => has(q.no, q.customer, q.pol, q.pod, q.carrier)).sort((a, b) => b.no.localeCompare(a.no, undefined, { numeric: true })))
const rates = computed(() => store.list('rate').filter((r) => has(r.carrier, r.pol, r.pod)).sort((a, b) => Number(isExpired(a)) - Number(isExpired(b)) || a.pol.localeCompare(b.pol) || a.pod.localeCompare(b.pod)))
const jobOf = (q: Quote) => jobs.jobs.find((j) => j.quoteId === q.id)
const STATES = { draft: 'Draft', sent: 'Sent', accepted: 'Accepted', declined: 'Declined', expired: 'Expired, no answer' }
const air = (type: string) => type.startsWith('air')
</script>

<template>
  <div class="head"><div><h1>Quotes</h1><p class="muted">Save what carriers charge, quote from it, and turn an accepted quotation into a job.</p></div>
    <div class="row"><RouterLink to="/rates/new" class="btn" :class="{ primary: showRates }"><Plus />New rate</RouterLink><RouterLink to="/quotes/new" class="btn" :class="{ primary: !showRates }"><Plus />New quotation</RouterLink></div></div>
  <RecordsGate>
    <div class="kinds" role="group" aria-label="Show">
      <button type="button" :aria-pressed="!showRates" @click="router.replace({ query: {} })"><FileSpreadsheet />Quotations <span>{{ store.list('quote').length }}</span></button>
      <button type="button" :aria-pressed="showRates" @click="router.replace({ query: { show: 'rates' } })"><Ship />Carrier rates <span>{{ store.list('rate').length }}</span></button>
    </div>
    <div class="filters"><label class="grow">Search <span class="with-icon"><Search /><input v-model="search" type="search" :placeholder="showRates ? 'Carrier or port' : 'Number, customer, carrier or port'" /></span></label></div>
    <template v-if="!showRates">
      <div v-if="!quotes.length" class="empty"><span class="tile"><FileSpreadsheet /></span><h2>{{ search ? 'No matches' : 'No quotations yet' }}</h2><p>{{ search ? 'Try fewer words.' : 'Start one, choose the charges and send it as a PDF.' }}</p></div>
      <table v-else class="list record-list">
        <thead><tr><th>Quotation</th><th>Customer</th><th>Route</th><th>Valid until</th><th class="num">Price (RM)</th><th>Status</th></tr></thead>
        <tbody>
          <tr v-for="q in quotes" :key="q.id">
            <td><span class="job-cell"><span class="tile"><component :is="TYPE_ICONS[q.type]" /></span><span><RouterLink :to="`/quotes/${q.id}`" class="ref">{{ q.no }}</RouterLink><small>{{ JOB_TYPES[q.type].label }}, {{ formatDate(q.date) }}</small></span></span></td>
            <td data-label="Customer">{{ q.customer || 'Not set' }}</td>
            <td data-label="Route"><span><PlaceName :place="q.pol" :air="air(q.type)" :name="q.pol || '?'" /> <ArrowRight class="arrow" aria-label="to" /> <PlaceName :place="q.pod" :air="air(q.type)" :name="q.pod || '?'" /></span></td>
            <td data-label="Valid until">{{ formatDate(q.validUntil) }}</td>
            <td data-label="Price (RM)" class="num">{{ money(quoteTotals(q).sell) }}</td>
            <td data-label="Status"><span class="badge" :class="{ done: q.status === 'accepted' || jobOf(q), late: quoteState(q) === 'expired' }">{{ jobOf(q) ? 'Accepted' : STATES[quoteState(q)] }}</span> <RouterLink v-if="jobOf(q)" :to="`/jobs/${jobOf(q)!.id}`">{{ jobOf(q)!.jobNo }}</RouterLink></td>
          </tr>
        </tbody>
      </table>
    </template>
    <template v-else>
      <div v-if="!rates.length" class="empty"><span class="tile"><Ship /></span><h2>{{ search ? 'No matches' : 'No carrier rates yet' }}</h2><p>{{ search ? 'Try fewer words.' : 'Save what a carrier charges on a route. A quotation for that route then offers it, cheapest first.' }}</p></div>
      <table v-else class="list record-list">
        <thead><tr><th>Carrier</th><th>Route</th><th>Transit</th><th>Charges</th><th>Valid until</th></tr></thead>
        <tbody>
          <tr v-for="r in rates" :key="r.id">
            <td><span class="job-cell"><span class="tile"><component :is="TYPE_ICONS[r.type]" /></span><span><RouterLink :to="`/rates/${r.id}`" class="ref">{{ r.carrier || 'Carrier not set' }}</RouterLink><small>{{ JOB_TYPES[r.type].label }}</small></span></span></td>
            <td data-label="Route"><span><PlaceName :place="r.pol" :air="air(r.type)" :name="r.pol || '?'" /> <ArrowRight class="arrow" aria-label="to" /> <PlaceName :place="r.pod" :air="air(r.type)" :name="r.pod || '?'" /></span></td>
            <td data-label="Transit">{{ r.transit || 'Not set' }}</td>
            <td data-label="Charges">{{ r.lines.length }}</td>
            <td data-label="Valid until">{{ formatDate(r.validUntil) }} <span v-if="isExpired(r)" class="badge late">Expired</span></td>
          </tr>
        </tbody>
      </table>
    </template>
  </RecordsGate>
</template>
