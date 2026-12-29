<script setup lang="ts">
import { Ban, Check, Download, ExternalLink, FileCheck2, LoaderCircle, RefreshCw, Save, Send, TriangleAlert } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { company, loadCompany, saveCompany } from '../lib/company'
import { ask } from '../lib/confirm'
import { accountOf } from '../lib/customers'
import { BUSINESS, cancelUntil, isActive, maySend, missing, publicLink, USUAL_BUSINESS, type TaxParty } from '../lib/einvoice'
import { cancelInvoice, checkEinvoiceState, einvoiceState, lookUp, sendInvoice } from '../lib/einvoicing'
import { files, saveToDevice, sha256 } from '../lib/files'
import { customer as customerOf, money, toDateString, type Job } from '../lib/job'
import { addFile, useJobStore } from '../stores/jobs'
import { useRecordStore } from '../stores/records'
import TaxFields from './TaxFields.vue'

const props = defineProps<{ job: Job }>()
const store = useJobStore()
const records = useRecordStore()
const e = computed(() => props.job.einvoice)
const live = computed(() => einvoiceState.value === 'live')
const name = computed(() => customerOf(props.job).trim())
const customer = computed(() => accountOf(name.value, store.jobs, records.list('customer'))?.info)
const lacks = computed(() => missing(props.job.bill!, company.value, customer.value))
const complete = computed(() => !!customer.value && !Object.values(lacks.value).flat().length)
const link = computed(() => publicLink(e.value))
const time = (at: Date | string) => new Date(at).toLocaleString('en-MY', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const WORDS = { Sending: 'Not sure it arrived', Submitted: 'LHDN is checking', Valid: 'Valid', Invalid: 'Refused', Cancelled: 'Cancelled' }

const busy = ref('')
const error = ref('')
const ready = ref(false)
async function run(what: string, how: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = what
  error.value = ''
  try {
    await how()
  } catch (x) {
    error.value = (x as Error).message
  } finally {
    busy.value = ''
  }
}
onMounted(() => run('load', async () => {
  await Promise.all([checkEinvoiceState(), loadCompany(), records.loaded ? undefined : records.refresh()])
  tax.value = { ...company.value.tax }
  msic.value = company.value.msic || USUAL_BUSINESS
  ready.value = true
  if (einvoiceState.value !== 'off' && ['Sending', 'Submitted'].includes(e.value?.status ?? '')) await lookUp(props.job.id)
}))

// --- Our own details ---
const tax = ref<TaxParty>({})
const msic = ref(USUAL_BUSINESS)
const saveOwn = () => run('own', () => saveCompany({ tax: JSON.parse(JSON.stringify(tax.value)), msic: msic.value }))

async function send() {
  const total = `Invoice ${props.job.bill!.no} for RM ${money(props.job.bill!.amount)} to ${customer.value!.name}.`
  const sure = live.value
    ? await ask('Send this invoice to LHDN?', `${total} This is the real tax system: it becomes an official e-invoice, and can only be cancelled within 72 hours.`, 'Send to LHDN')
    : await ask('Send a test to LHDN?', `${total} This goes to LHDN's test system and has no legal meaning.`, 'Send test')
  if (sure) await run('send', () => sendInvoice(props.job, company.value, customer.value!))
}
const cancelling = ref(false)
const reason = ref('')
const mayCancel = computed(() => e.value?.status === 'Valid' && Date.now() < +cancelUntil(e.value))
const cancel = () => run('cancel', async () => { await cancelInvoice(props.job, reason.value.trim()); cancelling.value = false; reason.value = '' })

/** The invoice as it was saved, now with the QR code of LHDN on it. */
const print = (keep: boolean) => run(keep ? 'keep' : 'print', async () => {
  const { bill } = props.job
  if (!bill?.draft) throw new Error('This invoice was saved before e-invoicing. Make and save it again.')
  const pdf = await (await import('../lib/outgoingPdf')).writePdf(bill.draft, company.value, e.value)
  const fileName = `${e.value!.live ? 'E-invoice' : 'TEST e-invoice'} ${bill.no}.pdf`
  if (!keep) return saveToDevice(pdf, fileName)
  const id = crypto.randomUUID()
  await files.put(id, pdf)
  const entry = { id, kind: 'sent_invoice' as const, refNo: bill.no, name: fileName, size: pdf.size, hash: await sha256(pdf), date: toDateString(new Date()) }
  await store.update(props.job.id, (j) => { addFile(j, entry) }).catch((x) => { files.remove(id).catch(() => {}); throw x })
})
const kept = computed(() => props.job.files?.some((f) => f.name === `E-invoice ${props.job.bill?.no}.pdf`))
</script>

<template>
  <section class="panel einv">
    <div class="head"><h2><FileCheck2 />E-invoice</h2><span v-if="einvoiceState === 'test'" class="badge">Test system</span><span v-if="einvoiceState === 'live'" class="badge done">Real system</span></div>
    <p v-if="!ready && busy" class="muted" role="status"><LoaderCircle class="spin" /> One moment…</p>
    <template v-if="e">
      <dl class="live-facts">
        <div><dt>{{ e.live ? 'Sent to LHDN' : 'Test sent to LHDN' }}</dt><dd>{{ e.no }}<small>RM {{ money(e.amount) }}, {{ time(e.sentAt) }}</small></dd></div>
        <div><dt>Status</dt><dd :class="{ loss: e.status === 'Invalid' || e.status === 'Sending' }">{{ WORDS[e.status] }}<small v-if="e.reason">{{ e.reason }}</small></dd></div>
        <div v-if="e.uuid"><dt>LHDN number</dt><dd class="uid">{{ e.uuid }}</dd></div>
      </dl>
      <div v-if="e.errors?.length && e.status === 'Invalid'" class="notice warn"><strong>What LHDN says</strong><ul><li v-for="x in e.errors" :key="x">{{ x }}</li></ul></div>
      <p v-if="e.status === 'Sending' && !busy" class="notice warn"><TriangleAlert /> The answer of LHDN got lost. Check now, so that the invoice isn't sent twice.</p>
      <p v-if="e.status === 'Valid' && !e.live" class="muted">The test worked. It has no legal meaning.</p>
      <div v-if="einvoiceState !== 'off'" class="row after">
        <template v-if="link"><button v-if="e.live && !kept" type="button" class="btn primary small" :disabled="!!busy" @click="print(true)"><Save />Save PDF with QR code to job</button>
          <button type="button" class="btn small" :disabled="!!busy" @click="print(false)"><Download />Download PDF with QR code</button>
          <a :href="link" target="_blank" rel="noopener" class="btn small"><ExternalLink />Open at LHDN</a></template>
        <button v-if="isActive(e) && !link" type="button" class="btn small" :disabled="!!busy" @click="run('look', () => lookUp(job.id))"><component :is="busy ? LoaderCircle : RefreshCw" :class="{ spin: busy }" />Check now</button>
        <button v-if="mayCancel && !cancelling" type="button" class="btn small" :disabled="!!busy" @click="cancelling = true"><Ban />Cancel e-invoice</button>
      </div>
      <form v-if="cancelling && mayCancel" class="einv-cancel" @submit.prevent="cancel"><label>Why is it cancelled? LHDN and the customer see this. <input v-model="reason" maxlength="300" required placeholder="Wrong amount" /></label>
        <div class="row after"><button class="btn small danger" :disabled="!!busy || !reason.trim()"><Ban />Cancel at LHDN</button><button type="button" class="btn small" @click="cancelling = false">Keep it</button></div></form>
      <p v-if="e.status === 'Valid'" class="muted">{{ mayCancel ? `Can be cancelled until ${time(cancelUntil(e))}.` : 'Can no longer be cancelled. Correct it with a credit note in the MyInvois portal.' }}</p>
    </template>

    <template v-if="ready">
      <p v-if="einvoiceState === 'off'" class="muted">Sending to LHDN is not switched on yet. It needs the MyInvois keys in Cloudflare. The README says how. You can already fill in the details below.</p>
      <template v-if="maySend(job, live)">
        <p v-if="records.notSetUp" class="notice warn">{{ records.error }}</p>
        <ul v-else-if="!complete" class="lacks">
          <li v-if="lacks.company.length"><TriangleAlert /><span>Our own company: enter {{ lacks.company.join(', ') }}.</span></li>
          <li v-if="!customer || lacks.customer.length"><TriangleAlert /><span><RouterLink :to="`/customers/${encodeURIComponent(name)}`">{{ name || 'The customer' }}</RouterLink>: enter {{ lacks.customer.join(', ') }}.</span></li>
          <li v-for="x in lacks.invoice" :key="x"><TriangleAlert /><span>{{ x }}</span></li>
        </ul>
        <p v-else class="notice"><Check /> Everything LHDN asks for is filled in.</p>
        <div v-if="einvoiceState !== 'off'" class="row after"><button type="button" class="btn primary" :disabled="!!busy || !complete" @click="send"><component :is="busy === 'send' ? LoaderCircle : Send" :class="{ spin: busy === 'send' }" />{{ busy === 'send' ? 'LHDN is checking…' : live ? 'Send to LHDN' : 'Send test to LHDN' }}</button></div>
      </template>
      <details class="einv-own" :open="!!lacks.company.length && maySend(job, live)">
        <summary>Our own tax details</summary>
        <TaxFields own :tax="tax" @change="tax = $event" />
        <div class="form"><label class="wide">Kind of business <select v-model="msic"><option v-for="(label, id) in BUSINESS" :key="id" :value="String(id)">{{ id }} {{ label }}</option></select></label></div>
        <div class="row after"><button type="button" class="btn small" :disabled="!!busy" @click="saveOwn"><Save />Save our details</button></div>
      </details>
    </template>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </section>
</template>
