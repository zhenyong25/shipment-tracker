<script setup lang="ts">
import { ArrowLeft, Check, Download, FilePen, LoaderCircle, Percent, Save, Share2 } from '@lucide/vue'
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import NotFoundView from './NotFoundView.vue'
import LetterheadForm from '../components/LetterheadForm.vue'
import PdfView from '../components/PdfView.vue'
import { company, saveCompany } from '../lib/company'
import { isLocked } from '../lib/einvoice'
import { findCharge, RATES, sstByRate, sstTotal, usualRate } from '../lib/sst'
import { files, saveToDevice, sha256, type StoredFile } from '../lib/files'
import { money, sum, toDateString, type Job } from '../lib/job'
import { JOB_TYPES } from '../lib/jobTypes'
import { blocker, draft, draftTotal, OUTGOING, outgoingFor, rateLines, unprintable, type Draft, type Line, type OutgoingKind } from '../lib/outgoing'
import { addFile, useJobStore } from '../stores/jobs'

/** Writes a document for a job, shows it as it will look, and keeps it with the job. */
const props = defineProps<{ id: string; kind: string }>()
const store = useJobStore()
const router = useRouter()
const job = computed(() => store.byId(props.id))
const kind = props.kind as OutgoingKind
const valid = computed(() => !!job.value && outgoingFor(job.value).includes(kind))
const def = OUTGOING[kind]
const stopped = computed(() => (valid.value ? blocker(kind, job.value!) : ''))

const form = reactive<Draft>(job.value && def ? draft(kind, job.value) : ({} as Draft))
const error = ref('')
const busy = ref('')
const saved = ref(false)
const pdf = shallowRef<Blob>()

const odd = computed(() => (valid.value ? unprintable(form, company.value.name, company.value.details, company.value.payment) : ''))
/** Another job that already uses this invoice number. */
const taken = computed(() => (kind === 'invoice' ? store.jobs.find((j) => j.id !== props.id && j.fields.invoiceNo?.trim().toLowerCase() === form.number.trim().toLowerCase()) : undefined))
const fileName = computed(() => `${def.label} ${form.number}`.replace(/[^\p{L}\p{N} ._-]+/gu, '-') + '.pdf')
const pdfFile = () => new File([pdf.value!], fileName.value, { type: 'application/pdf' })
const canShare = computed(() => !!pdf.value && !!navigator.canShare?.({ files: [pdfFile()] }))

const unset = computed(() => (kind === 'invoice' && company.value.sstNo ? form.lines?.find((l) => l.rate === undefined) : undefined))
const rates = () => Object.fromEntries((form.lines ?? []).filter((l) => l.chargeId && l.rate !== undefined && usualRate(findCharge(l.chargeId)!, company.value.sstRates) !== l.rate).map((l) => [l.chargeId!, l.rate!]))
const changedRates = computed(() => Object.keys(rates()).length > 0)
const locked = computed(() => (kind === 'invoice' && job.value && isLocked(job.value) ? `Invoice ${job.value.einvoice!.no} is at LHDN. Cancel the e-invoice on the costing sheet before you save another one.` : ''))
const setRate = (l: Line, e: Event) => { l.rate = Number((e.target as HTMLSelectElement).value) }
async function remember() {
  busy.value = 'rates'
  try {
    await saveCompany({ sstRates: { ...company.value.sstRates, ...rates() } })
  } catch (e) {
    error.value = `The rates were not saved. ${(e as Error).message}`
  } finally {
    busy.value = ''
  }
}
watch(() => company.value.sstNo, () => { if (kind === 'invoice' && form.lines) rateLines(form.lines, company.value) })

let timer = 0
let round = 0
async function draw() {
  const mine = ++round
  try {
    const { writePdf } = await import('../lib/outgoingPdf')
    const made = await writePdf(JSON.parse(JSON.stringify(form)), { ...company.value })
    if (mine === round) { pdf.value = made; error.value = '' }
  } catch (e) {
    if (mine === round) error.value = `The PDF can't be made. ${(e as Error).message}`
  }
}
watch([form, company], () => {
  if (!valid.value || stopped.value) return
  saved.value = false
  clearTimeout(timer)
  timer = window.setTimeout(draw, 350)
}, { deep: true })
/** The letterhead has loaded. */
function ready() {
  if (kind === 'invoice' && form.lines) rateLines(form.lines, company.value)
  if (valid.value && !stopped.value) draw()
}
onBeforeUnmount(() => { clearTimeout(timer); round++ })

async function keep() {
  if (busy.value) return
  busy.value = 'keep'
  error.value = ''
  let stored = ''
  try {
    if (!form.number.trim()) throw new Error('Enter a number first.')
    if (unset.value) throw new Error(`Choose the SST for ${unset.value.text}.`)
    if (taken.value) throw new Error(`Invoice number ${form.number} is already on job ${taken.value.jobNo}.`)
    if (locked.value) throw new Error(locked.value)
    clearTimeout(timer)
    await draw() // What is kept has to match the form, also when someone was just typing.
    if (error.value || !pdf.value) return
    const file = pdf.value
    const today = toDateString(new Date())
    const entry: StoredFile = { id: crypto.randomUUID(), kind: def.file, refNo: form.number.trim(), name: fileName.value, size: file.size, hash: await sha256(file), date: today }
    await files.put(entry.id, file)
    stored = entry.id
    const { date } = form
    const printed = JSON.parse(JSON.stringify(form)) as Draft
    const [total, sst] = [draftTotal(printed), sstTotal(printed.lines)]
    await store.update(props.id, (j: Job) => {
      addFile(j, entry)
      if (kind === 'invoice') {
        if (isLocked(j)) throw new Error('Someone just sent the invoice of this job to LHDN.')
        j.fields.invoiceNo = entry.refNo
        j.bill = { no: entry.refNo, date: date || today, amount: total, sst, draft: printed }
      }
      const step = def.step?.(j)
      if (step && JOB_TYPES[j.type].steps.some((s) => s.id === step)) j.steps[step] ??= date || today
    })
    saved.value = true
  } catch (e) {
    if (stored) files.remove(stored).catch(() => {})
    error.value = `Not saved. ${(e as Error).message}`
  } finally {
    busy.value = ''
  }
}
const share = () => navigator.share({ files: [pdfFile()], title: fileName.value }).catch(() => {}) // Closing the share menu is not an error.
</script>

<template>
  <NotFoundView v-if="!valid" />
  <template v-else>
    <div class="head">
      <div><RouterLink :to="`/jobs/${id}`" class="back"><ArrowLeft />Job {{ job!.jobNo }}</RouterLink><h1>{{ def.label }}</h1><p class="muted">Filled in from the job. What you change here only changes this document.</p></div>
    </div>
    <div v-if="stopped" class="empty"><span class="tile"><FilePen /></span><h2>Not yet</h2><p>{{ stopped }}</p><RouterLink :to="`/jobs/${id}?tab=costing`" class="btn primary">Open costing</RouterLink></div>
    <div v-else class="make">
      <form class="panel" @submit.prevent="keep">
        <section class="make-part">
          <LetterheadForm :payment="kind === 'invoice'" @ready="ready" />
        </section>
        <section class="make-part">
          <h2><FilePen />Document</h2>
          <div class="form make-form">
            <label>{{ kind === 'invoice' ? 'Invoice number' : 'Reference' }} <input v-model="form.number" required maxlength="60" /></label>
            <label>Date <input v-model="form.date" type="date" required /></label>
            <label class="wide">{{ kind === 'invoice' ? 'Bill to, with the address' : 'To, with the address' }} <textarea v-model="form.to" rows="3" maxlength="600" /></label>
            <label class="wide">Notes <textarea v-model="form.notes" rows="3" maxlength="2000" /></label>
          </div>
          <p v-if="taken" class="error">Invoice number {{ form.number }} is already on job {{ taken.jobNo }}.</p>
        </section>
        <section v-if="kind === 'invoice'" class="make-part">
          <h2><Percent />Charges and SST</h2>
          <p class="muted">The charges are the amounts on the <RouterLink :to="`/jobs/${id}?tab=costing`">costing sheet</RouterLink>.</p>
          <ul class="offers">
            <li v-for="(l, i) in form.lines" :key="i"><span class="fill">{{ l.text }}</span><span class="sum">RM {{ money(l.amount) }}</span>
              <select v-if="company.sstNo" class="sst-pick" :class="{ loss: l.rate === undefined }" :value="l.rate ?? ''" :aria-label="`SST on ${l.text}`" @change="setRate(l, $event)"><option value="" disabled>Choose SST</option><option v-for="r in RATES" :key="r" :value="r">{{ r ? `SST ${r}%` : 'No SST' }}</option></select></li>
          </ul>
          <dl class="sums"><div><dt>Total without SST</dt><dd>RM {{ money(sum(form.lines.map((l) => l.amount))) }}</dd></div>
            <div v-for="t in sstByRate(form.lines)" :key="t.rate"><dt>SST {{ t.rate }}% on RM {{ money(t.amount) }}</dt><dd>RM {{ money(t.tax) }}</dd></div>
            <div class="sum-total"><dt>Total</dt><dd>RM {{ money(draftTotal(form)) }}</dd></div></dl>
          <p v-if="!company.sstNo" class="notice">No SST is charged. If the company is registered for SST, add the number under Letterhead.</p>
          <p v-else-if="unset" class="notice warn">RAF's sheet doesn't say whether {{ unset.text }} has SST. Choose it above.</p>
          <p v-else-if="changedRates" class="row after"><button type="button" class="btn small" :disabled="!!busy" @click="remember"><Check />Use these rates next time</button></p>
        </section>
        <details class="make-part"><summary>Shipment details</summary>
          <div class="form make-form"><label v-for="r in form.rows" :key="r.label">{{ r.label }} <input v-model="r.value" maxlength="400" /></label></div>
          <p class="muted after">Empty ones are left out.</p>
        </details>
        <p v-if="odd" class="notice warn">These characters can't be printed: {{ odd.slice(0, 40) }}. Write that part in English letters.</p>
        <div class="save-bar">
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <p v-if="saved" class="notice did fill" role="status">Kept with the job.<button type="button" class="btn small" @click="router.push(`/jobs/${id}?tab=documents`)">See its PDFs</button></p>
          <button class="btn primary" :disabled="!!busy || !pdf || saved"><component :is="busy === 'keep' ? LoaderCircle : saved ? Check : Save" :class="{ spin: busy === 'keep' }" />{{ saved ? 'Saved' : 'Save to job' }}</button>
          <button type="button" class="btn" :disabled="!pdf || !!unset" @click="saveToDevice(pdf!, fileName)"><Download />Download</button>
          <button v-if="canShare" type="button" class="btn" :disabled="!!unset" @click="share"><Share2 />Share</button>
          <small v-if="def.stepLabel && !saved" class="fill">Saving also ticks “{{ def.stepLabel }}”.</small>
        </div>
      </form>
      <section class="preview" aria-label="Preview"><PdfView v-if="pdf" :file="pdf"><span class="pdf-name">{{ fileName }}</span></PdfView><p v-else-if="!error" class="muted" role="status"><LoaderCircle class="spin" /> Making the PDF…</p></section>
    </div>
  </template>
</template>
