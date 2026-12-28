<script setup lang="ts">
import { BadgeCheck, Box, BriefcaseBusiness, Check, CircleX, Coins, Copy, Download, FilePen, LoaderCircle, Percent, Save, Send, Share2, Ship, Trash2 } from '@lucide/vue'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import LetterheadForm from './LetterheadForm.vue'
import PdfView from './PdfView.vue'
import PlaceList from './PlaceList.vue'
import PriceLines from './PriceLines.vue'
import { CHARGES } from '../lib/charges'
import { company } from '../lib/company'
import { creditCheck } from '../lib/creditCheck'
import { ask } from '../lib/confirm'
import { saveToDevice } from '../lib/files'
import { customer, formatDate, money } from '../lib/job'
import { JOB_TYPE_IDS, JOB_TYPES } from '../lib/jobTypes'
import { percent } from '../lib/money'
import { unprintable } from '../lib/outgoing'
import { addMarkup, applyRate, newQuote, nextQuoteNo, quoteDraft, quoteProblem, quoteState, quoteToJob, quoteTotals, ratesFor, type QuoteCargo, type QuoteStatus } from '../lib/quotes'
import { useRecordForm } from '../lib/recordForm'
import { useJobStore } from '../stores/jobs'
import { useRecordStore } from '../stores/records'

const props = defineProps<{ id: string }>()
const router = useRouter()
const store = useRecordStore()
const jobs = useJobStore()
const isNew = props.id === 'new'
const gone = !isNew && !store.row('quote', props.id)
const { form, version, changed, busy, error, save, forget } = useRecordForm('quote', props.id, () => newQuote(store.list('quote')))

const job = computed(() => jobs.jobs.find((j) => j.quoteId === form.id))
const problem = computed(() => quoteProblem(form))
const totals = computed(() => quoteTotals(form))
const margin = computed(() => (totals.value.sell ? percent((totals.value.profit / totals.value.sell) * 100) : ''))
const offers = computed(() => ratesFor(form, store.list('rate')))
const customers = computed(() => [...new Set(jobs.jobs.map(customer).concat(store.list('quote').map((q) => q.customer)).filter(Boolean))].sort())
const markup = ref<number | ''>('')
watch(() => form.type, (type) => { for (const l of form.lines) if (!CHARGES[type].some((c) => c.id === l.chargeId)) l.chargeId = CHARGES[type][0]!.id })

type CargoKey = keyof QuoteCargo
const CARGO: { key: CargoKey; label: string; step: string }[] = [
  { key: 'c20', label: "20' containers", step: '1' }, { key: 'c40', label: "40' or 45' containers", step: '1' }, { key: 'packages', label: 'Packages', step: '1' }, { key: 'weight', label: 'Gross weight (kg)', step: '0.01' }, { key: 'cbm', label: 'Volume (CBM)', step: '0.001' },
]
const cargoBoxes = computed(() => CARGO.filter((c) => !form.type.startsWith('air') || !c.key.startsWith('c2') && !c.key.startsWith('c4')))
function setCargo(key: CargoKey, e: Event) {
  const { value } = e.target as HTMLInputElement
  if (value === '' || !(Number(value) >= 0)) delete form.cargo[key]
  else form.cargo[key] = Number(value)
}

async function keep(status?: QuoteStatus) {
  if (!form.no.trim()) return void (error.value = 'Enter a number first.')
  const before = form.status
  if (status) form.status = status
  if (!(await save())) return void (form.status = before)
  if (isNew) router.replace(`/quotes/${form.id}`)
}
async function toJob() {
  if (problem.value) return void (error.value = problem.value)
  if (!job.value && !(await creditCheck(form.customer))) return
  const before = form.status
  form.status = 'accepted'
  if (changed.value && !(await save())) return void (form.status = before)
  if (job.value) return void router.push(`/jobs/${job.value.id}`)
  busy.value = true
  try {
    const quote = JSON.parse(JSON.stringify(form))
    const id = await jobs.create(form.type, jobs.suggestJobNo(form.type), (j) => quoteToJob(quote, j))
    router.push(`/jobs/${id}`)
  } catch (e) {
    error.value = `The job was not made. ${(e as Error).message}`
  } finally {
    busy.value = false
  }
}
async function again() {
  const next = { ...JSON.parse(JSON.stringify(form)), ...(({ id, date, validUntil }) => ({ id, date, validUntil }))(newQuote([])), no: nextQuoteNo(store.list('quote')), status: 'draft' as const }
  try {
    await store.save('quote', next)
    router.push(`/quotes/${next.id}`)
  } catch (e) {
    error.value = `Not copied. ${(e as Error).message}`
  }
}
async function remove() {
  if (!(await ask(`Delete quotation ${form.no}?`, 'A job that was made from it stays.', 'Delete quotation'))) return
  try {
    await store.remove(form.id)
    forget()
    router.push('/quotes')
  } catch (e) {
    error.value = `Not deleted. ${(e as Error).message}`
  }
}

// --- The PDF ---
const ready = ref(false)
const pdf = shallowRef<Blob>()
const pdfError = ref('')
const drawing = ref(false)
const odd = computed(() => unprintable(quoteDraft(form), company.value.name, company.value.details))
const fileName = computed(() => `Quotation ${form.no}`.replace(/[^\p{L}\p{N} ._-]+/gu, '-') + '.pdf')
const pdfFile = () => new File([pdf.value!], fileName.value, { type: 'application/pdf' })
const canShare = computed(() => !!pdf.value && !!navigator.canShare?.({ files: [pdfFile()] }))
const share = () => navigator.share({ files: [pdfFile()], title: fileName.value }).catch(() => {}) // Closing the share menu is not an error.
let timer = 0
let round = 0
watch([form, company, ready], () => {
  clearTimeout(timer)
  const mine = ++round
  drawing.value = ready.value && !problem.value // What is shown may be older than the form until it is drawn again.
  if (!drawing.value) return void (pdf.value = undefined)
  timer = window.setTimeout(async () => {
    try {
      const { writePdf } = await import('../lib/outgoingPdf')
      const made = await writePdf(quoteDraft(JSON.parse(JSON.stringify(form))), { ...company.value })
      if (mine === round) { pdf.value = made; pdfError.value = '' }
    } catch (e) {
      if (mine === round) pdfError.value = `The PDF can't be made. ${(e as Error).message}`
    } finally {
      if (mine === round) drawing.value = false
    }
  }, 400)
}, { deep: true })
onBeforeUnmount(() => { clearTimeout(timer); round++ })
const STATES = { draft: 'Draft', sent: 'Sent', accepted: 'Accepted', declined: 'Declined', expired: 'Expired, no answer' }
</script>

<template>
  <div v-if="gone" class="empty"><h2>This quotation no longer exists</h2><p>Someone may have deleted it.</p></div>
  <form v-else @submit.prevent="keep()">
    <div class="head">
      <div><h1>{{ isNew ? 'New quotation' : form.no }}</h1>
        <p v-if="version" class="badges"><span class="badge" :class="{ done: form.status === 'accepted', late: quoteState(form) === 'expired' }">{{ STATES[quoteState(form)] }}</span><span v-if="form.updatedBy" class="muted">Last changed by {{ store.row('quote', form.id)?.data.updatedBy }}</span></p></div>
      <div v-if="version" class="row"><button type="button" class="btn" @click="again"><Copy />Copy</button><button type="button" class="btn danger" @click="remove"><Trash2 />Delete</button></div>
    </div>
    <p v-if="job" class="notice did"><BadgeCheck />Turned into job <RouterLink :to="`/jobs/${job.id}`">{{ job.jobNo }}</RouterLink>. Changes here don't change the job.</p>

    <section class="panel">
      <h2><Ship />Customer and route</h2>
      <div class="form">
        <label>Quotation number <input v-model="form.no" maxlength="40" required /></label>
        <label>Date <input v-model="form.date" type="date" required /></label>
        <label>Valid until <input v-model="form.validUntil" type="date" /></label>
        <label class="wide">Customer <input v-model="form.customer" list="customers" maxlength="200" /></label>
        <label>Service <select v-model="form.type"><option v-for="t in JOB_TYPE_IDS" :key="t" :value="t">{{ JOB_TYPES[t].label }}</option></select></label>
        <label>From <input v-model="form.pol" list="places" maxlength="120" /></label>
        <label>To <input v-model="form.pod" list="places" maxlength="120" /></label>
        <label>Carrier <input v-model="form.carrier" maxlength="120" /></label>
        <label>Transit time <input v-model="form.transit" maxlength="60" /></label>
        <label>USD to RM rate <input v-model.number="form.fxRate" type="number" min="0" step="0.0001" /></label>
      </div>
      <datalist id="customers"><option v-for="c in customers" :key="c" :value="c" /></datalist>
      <PlaceList :air="form.type.startsWith('air')" />
    </section>
    <section class="panel">
      <h2><Box />Cargo</h2>
      <div class="form">
        <label class="wide">Goods <input v-model="form.description" maxlength="200" /></label>
        <label v-for="c in cargoBoxes" :key="c.key">{{ c.label }} <input type="number" min="0" :step="c.step" :value="form.cargo[c.key]" @change="setCargo(c.key, $event)" /></label>
      </div>
    </section>

    <section v-if="offers.length" class="panel">
      <h2><Coins />Saved rates for this route</h2>
      <ul class="offers">
        <li v-for="(o, i) in offers" :key="o.rate.id"><span class="fill"><strong>{{ o.rate.carrier }}</strong><small>{{ [o.rate.transit, o.rate.validUntil && `valid until ${formatDate(o.rate.validUntil)}`, o.rate.notes].filter(Boolean).join(' · ') }}</small></span>
          <span class="sum">{{ o.cost === undefined ? 'Needs the cargo or USD rate' : `RM ${money(o.cost)}` }}<small v-if="i === 0 && offers.length > 1 && o.cost !== undefined">Cheapest</small></span>
          <button type="button" class="btn small" @click="applyRate(form, o.rate)">Use</button></li>
      </ul>
    </section>

    <section>
      <div class="head"><h2><Coins />Charges</h2>
        <div class="markup"><label>Add to the cost (%) <input v-model="markup" type="number" min="0" step="0.1" /></label><button type="button" class="btn small" :disabled="markup === ''" @click="addMarkup(form, Number(markup))"><Percent />Set prices</button></div></div>
      <PriceLines v-model="form.lines" :type="form.type" :quote="form" />
      <dl v-if="form.lines.length" class="tiles quote-sums">
        <div><dt>Price</dt><dd>RM {{ money(totals.sell) }}</dd></div><div><dt>Cost</dt><dd>RM {{ money(totals.cost) }}</dd></div>
        <div><dt>{{ totals.profit < 0 ? 'Loss' : 'Profit' }}</dt><dd :class="{ loss: totals.profit < 0 }">RM {{ money(totals.profit) }}</dd><dd class="then">{{ totals.noCost ? `${totals.noCost} without a cost` : margin && `${margin} margin` }}</dd></div>
      </dl>
    </section>
    <section class="panel"><label class="notes-box">Terms, printed at the bottom <textarea v-model="form.notes" rows="3" maxlength="2000" /></label></section>

    <div class="quote-bar">
      <button class="btn primary" :disabled="busy || (!changed && !isNew)"><component :is="busy ? LoaderCircle : changed || isNew ? Save : Check" :class="{ spin: busy }" />{{ changed || isNew ? 'Save' : 'Saved' }}</button>
      <template v-if="version && !job">
        <button v-if="form.status === 'draft'" type="button" class="btn" :disabled="busy || !!problem" @click="keep('sent')"><Send />Mark as sent</button>
        <button type="button" class="btn" :disabled="busy || !!problem" @click="toJob"><BriefcaseBusiness />Accepted: turn into a job</button>
        <button v-if="form.status === 'sent'" type="button" class="btn" :disabled="busy" @click="keep('declined')"><CircleX />Declined</button>
      </template>
      <span v-if="problem" class="muted">{{ problem }}</span>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </form>

  <section v-if="!gone" class="quote-pdf">
    <h2><FilePen />PDF for the customer</h2>
    <p class="muted">Shows the prices, never your costs.</p>
    <div class="panel"><LetterheadForm @ready="ready = true" /></div>
    <p v-if="odd" class="notice warn">These characters can't be printed: {{ odd.slice(0, 40) }}. Write that part in English letters.</p>
    <p v-if="pdfError" class="error" role="alert">{{ pdfError }}</p>
    <p v-if="problem" class="notice">{{ problem }}</p>
    <template v-else-if="pdf">
      <div class="row after"><button type="button" class="btn" :disabled="drawing" @click="saveToDevice(pdf!, fileName)"><Download />Download PDF</button><button v-if="canShare" type="button" class="btn" :disabled="drawing" @click="share"><Share2 />Share</button></div>
      <div class="preview after"><PdfView :file="pdf"><span class="pdf-name">{{ fileName }}</span></PdfView></div>
    </template>
    <p v-else class="muted" role="status"><LoaderCircle class="spin" /> Making the PDF…</p>
  </section>
</template>
