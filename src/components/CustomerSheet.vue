<script setup lang="ts">
import { BadgeCheck, Check, CheckCheck, Contact, ReceiptText, Save, Trash2, TriangleAlert, Wallet } from '@lucide/vue'
import { computed, onMounted, reactive, ref } from 'vue'
import { ask } from '../lib/confirm'
import { accountOf, BUCKETS, creditWarning, DEFAULT_TERM, type Customer, type Owed, type Receipt } from '../lib/customers'
import { formatDate, money, toDateString, type Job } from '../lib/job'
import { useRecordForm } from '../lib/recordForm'
import { checkEinvoiceState } from '../lib/einvoicing'
import { useJobStore } from '../stores/jobs'
import { useRecordStore } from '../stores/records'
import TaxFields from './TaxFields.vue'

const props = defineProps<{ name: string }>()
const jobs = useJobStore()
const records = useRecordStore()
const account = computed(() => accountOf(props.name, jobs.jobs, records.list('customer')))
const { form, version, changed, busy, error, save } = useRecordForm('customer', account.value?.info?.id ?? '', (): Customer => ({ id: crypto.randomUUID(), name: account.value?.name ?? props.name }))
const warning = computed(() => creditWarning(props.name, jobs.jobs, records.list('customer')))
function number(key: 'limit' | 'termDays', e: Event) {
  const { value } = e.target as HTMLInputElement
  if (value === '' || !(Number(value) >= 0)) delete form[key]
  else form[key] = Number(value)
}

onMounted(checkEinvoiceState)

// --- Payments ---
const paying = ref('')
const pay = reactive({ date: '', amount: '' as number | '', ref: '' })
const payError = ref('')
const working = ref(false)
function start(o: Owed) {
  paying.value = o.job.id
  Object.assign(pay, { date: toDateString(new Date()), amount: o.owed, ref: '' })
}
async function receive(o: Owed) {
  const receipt: Receipt = { id: crypto.randomUUID(), date: pay.date, amount: Number(pay.amount), ...(pay.ref.trim() && { ref: pay.ref.trim() }) }
  if (!(receipt.amount > 0) || !receipt.date) return void (payError.value = 'Enter the date and the amount.')
  await change(o.job.id, (j) => { if (!j.receipts?.some((r) => r.id === receipt.id)) j.receipts = [...(j.receipts ?? []), receipt] })
  if (!payError.value) paying.value = ''
}
const removeReceipt = (job: Job, id: string) => change(job.id, (j) => { j.receipts = j.receipts?.filter((r) => r.id !== id) })
async function change(id: string, how: (j: Job) => void) {
  if (working.value) return
  working.value = true
  payError.value = ''
  try {
    await jobs.update(id, how)
  } catch (e) {
    payError.value = `Not saved. ${(e as Error).message}`
  } finally {
    working.value = false
  }
}
/** For jobs from before payments were kept here. */
async function allPaid() {
  const open = account.value!.open
  if (!(await ask(`Mark ${open.length} ${open.length === 1 ? 'job' : 'jobs'} as paid?`, `This records RM ${money(account.value!.owed)} as received today from ${account.value!.name}.`, 'Mark as paid'))) return
  const date = toDateString(new Date())
  for (const o of open) {
    const id = crypto.randomUUID()
    await change(o.job.id, (j) => { if (!j.receipts?.some((r) => r.id === id)) j.receipts = [...(j.receipts ?? []), { id, date, amount: o.owed }] })
    if (payError.value) return
  }
}
const receipts = computed(() => (account.value?.jobs ?? []).flatMap((job) => (job.receipts ?? []).map((r) => ({ job, r }))).sort((a, b) => b.r.date.localeCompare(a.r.date)))
const SHOWN = 10
const more = ref(false)
</script>

<template>
  <h1>{{ account?.name ?? name }}</h1>
  <p v-if="warning" class="notice warn"><TriangleAlert /> <strong>Over the credit limit.</strong> {{ warning }}</p>
  <dl v-if="account" class="tiles aging-tiles"><div><dt>Owes us</dt><dd>RM {{ money(account.owed) }}</dd></div>
    <div v-for="(b, i) in BUCKETS" :key="b"><dt>{{ b }}</dt><dd :class="{ loss: i === 3 && account.buckets[i] }">RM {{ money(account.buckets[i]!) }}</dd></div></dl>

  <section v-if="account" class="panel">
    <div class="head"><h2><ReceiptText />Not paid yet</h2><button v-if="account.open.length > 1" type="button" class="btn small" :disabled="working" @click="allPaid"><CheckCheck />Mark all as paid</button></div>
    <p v-if="!account.open.length" class="clear"><BadgeCheck />Nothing to collect.</p>
    <ul v-else class="offers">
      <li v-for="o in account.open" :key="o.job.id">
        <span class="fill"><RouterLink :to="`/jobs/${o.job.id}?tab=costing`" class="ref">{{ o.job.bill?.no || o.job.fields.invoiceNo || o.job.jobNo }}</RouterLink><small>{{ o.job.jobNo }} · billed {{ formatDate(o.date) }}, {{ o.days }} days ago{{ o.received ? ` · RM ${money(o.received)} of ${money(o.total!)} paid` : '' }}</small></span>
        <span class="sum">RM {{ money(o.owed) }}<small v-if="o.overdue" class="loss">Overdue</small></span>
        <button v-if="paying !== o.job.id" type="button" class="btn small" :aria-label="`Enter a payment for ${o.job.jobNo}`" @click="start(o)">Enter payment</button>
        <form v-else class="markup pay-form" @submit.prevent="receive(o)"><label>Received on <input v-model="pay.date" type="date" required /></label><label>Amount (RM) <input v-model.number="pay.amount" type="number" min="0.01" step="0.01" required /></label><label>Reference <input v-model="pay.ref" maxlength="80" /></label>
          <button class="btn small primary" :disabled="working"><Check />Save payment</button><button type="button" class="btn small" @click="paying = ''">Cancel</button></form>
      </li>
    </ul>
    <p v-if="account.unknown.length" class="notice">Billed, but the amount isn't known: <template v-for="(o, i) in account.unknown" :key="o.job.id">{{ i ? ', ' : '' }}<RouterLink :to="`/jobs/${o.job.id}?tab=costing`">{{ o.job.jobNo }}</RouterLink></template>. Enter the selling prices or the USD rate.</p>
    <p v-if="account.unbilled" class="muted">RM {{ money(account.unbilled) }} is priced but not billed yet.</p>
    <p v-if="payError" class="error" role="alert">{{ payError }}</p>
  </section>

  <form class="panel" @submit.prevent="save">
    <h2><Contact />Details and credit</h2>
    <div class="form">
      <label>Credit limit (RM) <input type="number" min="0" step="0.01" :value="form.limit" placeholder="No limit" @change="number('limit', $event)" /></label>
      <label>Days to pay <input type="number" min="0" step="1" :value="form.termDays" :placeholder="String(DEFAULT_TERM)" @change="number('termDays', $event)" /></label>
      <label>Contact person <input v-model="form.contact" maxlength="120" /></label>
      <label>Email <input v-model="form.email" type="email" maxlength="200" /></label>
      <label>Phone <input v-model="form.phone" type="tel" maxlength="60" /></label>
      <label class="wide">Address <textarea v-model="form.address" rows="2" maxlength="600" /></label>
      <label class="wide">Notes <textarea v-model="form.notes" rows="2" maxlength="2000" /></label>
    </div>
    <details class="einv-own"><summary>Tax details for e-invoices</summary><TaxFields :tax="form.tax" @change="form.tax = $event" /></details>
    <div class="row after"><button class="btn primary" :disabled="busy || (!changed && !!version)"><component :is="changed || !version ? Save : Check" />{{ busy ? 'Saving…' : changed || !version ? 'Save customer' : 'Saved' }}</button></div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </form>

  <section v-if="receipts.length" class="panel">
    <h2><Wallet />Payments received</h2>
    <ul class="offers">
      <li v-for="{ job, r } in more ? receipts : receipts.slice(0, SHOWN)" :key="r.id"><span class="fill"><strong>{{ formatDate(r.date) }}</strong><small>{{ job.jobNo }}{{ r.ref ? ` · ${r.ref}` : '' }}</small></span><span class="sum">RM {{ money(r.amount) }}</span>
        <button type="button" class="icon-btn danger" title="Remove" :aria-label="`Remove the payment of RM ${money(r.amount)} for ${job.jobNo}`" :disabled="working" @click="removeReceipt(job, r.id)"><Trash2 /></button></li>
    </ul>
    <button v-if="receipts.length > SHOWN" type="button" class="btn small" @click="more = !more">{{ more ? 'Show fewer' : `Show all ${receipts.length}` }}</button>
  </section>
</template>
