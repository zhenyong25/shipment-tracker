<script setup lang="ts">
import { ArrowLeft, Building2, Check, Download, FilePen, LoaderCircle, Save, Share2 } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import NotFoundView from './NotFoundView.vue'
import PdfView from '../components/PdfView.vue'
import { company, companyShared, loadCompany, saveCompany } from '../lib/company'
import { isShared } from '../config'
import { files, saveToDevice, sha256, type StoredFile } from '../lib/files'
import { money, toDateString, type Job } from '../lib/job'
import { JOB_TYPES } from '../lib/jobTypes'
import { blocker, draft, draftTotal, OUTGOING, outgoingFor, unprintable, type Draft, type OutgoingKind } from '../lib/outgoing'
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
const letterhead = reactive({ ...company.value })
const editing = ref(false)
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
onMounted(async () => {
  if (!valid.value) return
  await loadCompany().catch((e) => (error.value = `The letterhead can't be loaded. ${(e as Error).message}`))
  Object.assign(letterhead, company.value)
  editing.value = !company.value.details
  if (!stopped.value) draw()
})
onBeforeUnmount(() => { clearTimeout(timer); round++ })

async function saveLetterhead() {
  busy.value = 'letterhead'
  try {
    await saveCompany({ ...letterhead })
    editing.value = false
  } catch (e) {
    error.value = `The letterhead was not saved. ${(e as Error).message}`
  } finally {
    busy.value = ''
  }
}
async function keep() {
  if (busy.value) return
  busy.value = 'keep'
  error.value = ''
  let stored = ''
  try {
    if (!form.number.trim()) throw new Error('Enter a number first.')
    if (taken.value) throw new Error(`Invoice number ${form.number} is already on job ${taken.value.jobNo}.`)
    clearTimeout(timer)
    await draw() // What is kept has to match the form, also when someone was just typing.
    if (error.value || !pdf.value) return
    const file = pdf.value
    const today = toDateString(new Date())
    const entry: StoredFile = { id: crypto.randomUUID(), kind: def.file, refNo: form.number.trim(), name: fileName.value, size: file.size, hash: await sha256(file), date: today }
    await files.put(entry.id, file)
    stored = entry.id
    const { date } = form
    await store.update(props.id, (j: Job) => {
      addFile(j, entry)
      if (kind === 'invoice') j.fields.invoiceNo = entry.refNo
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
          <div class="make-head"><h2><Building2 />Letterhead</h2><button v-if="!editing" type="button" class="btn small" @click="editing = true">Change</button></div>
          <template v-if="editing">
            <div class="form make-form">
              <label class="wide">Company name <input v-model="letterhead.name" maxlength="120" /></label>
              <label class="wide">Address, registration number, phone and email <textarea v-model="letterhead.details" rows="3" maxlength="600" /></label>
              <label v-if="kind === 'invoice'" class="wide">Payment details, printed on invoices <textarea v-model="letterhead.payment" rows="3" maxlength="600" placeholder="Bank, account number and payment terms" /></label>
            </div>
            <div class="row after"><button type="button" class="btn small primary" :disabled="!!busy" @click="saveLetterhead"><Check />Use this letterhead</button><button type="button" class="btn small" @click="editing = false">Cancel</button></div>
          </template>
          <p v-else class="muted make-plain">{{ company.name }}{{ company.details ? `\n${company.details}` : '' }}</p>
          <p v-if="isShared && !companyShared" class="notice warn">Only kept in this browser. To share it with everyone, run supabase/schema.sql in Supabase again.</p>
        </section>
        <section class="make-part">
          <h2><FilePen />Document</h2>
          <div class="form make-form">
            <label>{{ kind === 'invoice' ? 'Invoice number' : 'Reference' }} <input v-model="form.number" required maxlength="60" /></label>
            <label>Date <input v-model="form.date" type="date" required /></label>
            <label class="wide">{{ kind === 'invoice' ? 'Bill to, with the address' : 'To, with the address' }} <textarea v-model="form.to" rows="3" maxlength="600" /></label>
            <label v-if="kind === 'invoice'">SST in total (RM) <input v-model.number="form.sst" type="number" step="0.01" min="0" /></label>
            <label class="wide">Notes <textarea v-model="form.notes" rows="3" maxlength="2000" /></label>
          </div>
          <p v-if="kind === 'invoice'" class="muted after">Total RM {{ money(draftTotal(form)) }}. The charges are the amounts on the <RouterLink :to="`/jobs/${id}?tab=costing`">costing sheet</RouterLink>. SST is not worked out for you.</p>
          <p v-if="taken" class="error">Invoice number {{ form.number }} is already on job {{ taken.jobNo }}.</p>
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
          <button type="button" class="btn" :disabled="!pdf" @click="saveToDevice(pdf!, fileName)"><Download />Download</button>
          <button v-if="canShare" type="button" class="btn" @click="share"><Share2 />Share</button>
          <small v-if="def.stepLabel && !saved" class="fill">Saving also ticks “{{ def.stepLabel }}”.</small>
        </div>
      </form>
      <section class="preview" aria-label="Preview"><PdfView v-if="pdf" :file="pdf"><span class="pdf-name">{{ fileName }}</span></PdfView><p v-else-if="!error" class="muted" role="status"><LoaderCircle class="spin" /> Making the PDF…</p></section>
    </div>
  </template>
</template>
