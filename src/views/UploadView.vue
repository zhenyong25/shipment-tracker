<script setup lang="ts">
import { ArrowRight, Calculator, Check, ClipboardList, CloudUpload, FileText, FolderOpen, LoaderCircle, Minus, Paperclip, Plus, ReceiptText, Send } from '@lucide/vue'
import { computed, nextTick, ref, shallowReactive, watch } from 'vue'
import { useRoute } from 'vue-router'
import CheckDocument from '../components/CheckDocument.vue'
import PdfView from '../components/PdfView.vue'
import { parseDocument, type ParsedDoc } from '../lib/documents'
import { dropped, unpackEmails } from '../lib/dropped'
import { FILE_GROUPS, FILE_KINDS, MAX_MB, pdfProblem, type FileGroup, type FileKind } from '../lib/files'
import { readPdf } from '../lib/pdf'
import type { ShippingDocType } from '../lib/shippingDocs'
import { useJobStore } from '../stores/jobs'

interface Item {
  id: number
  file: File
  /** Missing when the app can't read this file. */
  doc?: ParsedDoc
  kind: FileKind
  refNo: string
  problem?: string
  state: 'todo' | 'saved' | 'skipped'
  job?: { id: string; jobNo: string }
}

const store = useJobStore()
const route = useRoute()
/** Set when the page was opened from a job. */
const jobId = computed(() => (route.query.job ? String(route.query.job) : undefined))
const forJob = computed(() => (jobId.value ? store.byId(jobId.value) : undefined))

const busy = ref(false)
const failed = ref<string[]>([])
const items = ref<Item[]>([])
const currentId = ref(-1)
const desk = ref<HTMLElement>()
const current = computed(() => items.value.find((i) => i.id === currentId.value))
const stage = computed(() => (!items.value.length ? 1 : current.value ? 2 : 3))
const saved = computed(() => items.value.filter((i) => i.state === 'saved'))
const checked = computed(() => items.value.filter((i) => i.state !== 'todo').length)
const groups = computed(() => (Object.keys(FILE_GROUPS) as FileGroup[])
  .map((id) => ({ id, ...FILE_GROUPS[id], items: items.value.filter((i) => FILE_KINDS[i.kind].group === id) })).filter((g) => g.items.length))
const savedJobs = computed(() => [...new Map(saved.value.map((i) => [i.job!.id, i.job!])).values()].map((job) => {
  const mine = saved.value.filter((i) => i.job!.id === job.id)
  return { ...job, items: mine, costs: mine.some((i) => FILE_KINDS[i.kind].group === 'invoice') }
}))

const GROUP_ICONS = { shipment: ClipboardList, invoice: ReceiptText, sent: Send, other: Paperclip }
const LANES: { group: FileGroup; examples: string }[] = [
  { group: 'shipment', examples: 'Booking, bill of lading, notice of arrival, commercial invoice, packing list, Form E' },
  { group: 'invoice', examples: 'Shipping line and haulier invoices' },
  { group: 'other', examples: 'Scans, quotations, K1 and K2, delivery orders, or a layout the app can\'t read' },
]
const STAGES = ['Add files', 'Check each one', 'Done']

const ORDER: ShippingDocType[] = ['bl', 'noa', 'packing_list', 'form_e', 'commercial_invoice']
/** The BL opens the job, then come the documents that can be matched to it, then costs, then files that are only kept. */
const rank = ({ doc }: Item) => (!doc ? ORDER.length + 1 : doc.kind === 'booking' ? -1 : doc.kind === 'shipping' ? ORDER.indexOf(doc.docType) : ORDER.length)
function describe(doc: ParsedDoc): { kind: FileKind; refNo: string } {
  if (doc.kind === 'booking') return { kind: 'booking', refNo: doc.fields.bookingNo ?? '' }
  if (doc.kind === 'shipping') return { kind: doc.docType, refNo: doc.refNo }
  return { kind: `invoice_${doc.source}`, refNo: doc.invoiceNo }
}

let lastId = 0
async function open(chosen: File[]) {
  if (!chosen.length || busy.value) return
  busy.value = true
  failed.value = []
  const read: Item[] = []
  const { files, problems } = await unpackEmails(chosen)
  failed.value.push(...problems)
  for (const file of files) {
    const bad = await pdfProblem(file)
    if (bad) {
      failed.value.push(`${file.name}: ${bad}`)
      continue
    }
    // Kept out of Vue's deep tracking: a File must reach the storage untouched.
    const item: Item = shallowReactive({ id: ++lastId, file, kind: 'other', refNo: '', state: 'todo' })
    try {
      item.doc = parseDocument(await readPdf(file))
      Object.assign(item, describe(item.doc))
    } catch (e) {
      item.problem = (e as Error).message
    }
    read.push(item)
  }
  if (read.length) {
    items.value = [...items.value, ...read].sort((a, b) => rank(a) - rank(b))
    if (!current.value) next()
  }
  busy.value = false
}
/** Files dropped on this or any other page. Those dropped while others are being read wait for their turn. */
watch([dropped, busy], () => {
  if (busy.value || !dropped.value.length) return
  const files = dropped.value
  dropped.value = []
  open(files)
}, { immediate: true })
function choose(e: Event) {
  const input = e.target as HTMLInputElement
  open([...(input.files ?? [])])
  input.value = '' // Lets the same file be chosen again.
}
function show(id: number) {
  currentId.value = id
  nextTick(() => {
    // The next document starts at the top, also when the last one was long.
    if (desk.value && desk.value.getBoundingClientRect().top < 0) desk.value.scrollIntoView()
  })
}
const next = () => show(items.value.find((i) => i.state === 'todo')?.id ?? -1)
function onSaved(item: Item, { kind, ...job }: { id: string; jobNo: string; kind: FileKind }) {
  Object.assign(item, { state: 'saved', job, kind })
  next()
}
function skip(item: Item) {
  item.state = 'skipped'
  next()
}
function restart() {
  items.value = []
  failed.value = []
}
const itemName = (i: Item) => (i.refNo || i.doc ? `${FILE_KINDS[i.kind].label} ${i.refNo}` : i.file.name)
</script>

<template>
  <div class="head upload-head">
    <div>
      <h1>Upload documents</h1>
      <p class="muted">The app reads what it can. You check it, and the PDF is kept with the job.<template v-if="forJob"> Adding to job <strong>{{ forJob.jobNo }}</strong>, unless a document clearly belongs to another job.</template></p>
    </div>
    <ol class="stages" aria-label="Progress">
      <li v-for="(s, i) in STAGES" :key="s" :class="{ done: stage > i + 1 }" :aria-current="stage === i + 1 ? 'step' : undefined"><span><Check v-if="stage > i + 1" /><template v-else>{{ i + 1 }}</template></span>{{ s }}</li>
    </ol>
  </div>
  <p v-for="f in failed" :key="f" class="error gap" role="alert">{{ f }}</p>

  <template v-if="stage === 1">
    <label class="drop">
      <span class="tile big"><component :is="busy ? LoaderCircle : CloudUpload" :class="{ spin: busy }" /></span>
      <strong>{{ busy ? 'Reading…' : 'Choose PDFs or drop them here' }}</strong>
      <span>Add everything for a shipment at once. PDFs up to {{ MAX_MB }} MB each, or emails saved as .eml. You can also drop files on any other page.</span>
      <input type="file" accept="application/pdf,.pdf,.eml" multiple class="file" :disabled="busy" @change="choose" />
    </label>
    <h2 class="lanes-title">What happens to each file</h2>
    <ul class="lanes">
      <li v-for="l in LANES" :key="l.group">
        <span class="tile" :class="l.group"><component :is="GROUP_ICONS[l.group]" /></span>
        <div><strong>{{ FILE_GROUPS[l.group].label }}</strong><p>{{ l.examples }}</p><span class="badge"><ArrowRight />{{ FILE_GROUPS[l.group].fills }}</span></div>
      </li>
    </ul>
    <details class="layouts"><summary>Layouts the app can read</summary>
      <p>Sinokor booking and invoice, CMA CGM / CNC waybill, arrival notice and invoice, Superb Logistics invoice, JinkoSolar invoice and packing list, and Chinese Form E. Anything else is kept as a PDF.</p></details>
  </template>

  <div v-else-if="current" ref="desk" class="desk">
    <aside class="queue" aria-label="Files">
      <p class="muted" role="status">{{ checked }} of {{ items.length }} checked</p>
      <template v-for="g in groups" :key="g.id">
        <h2><component :is="GROUP_ICONS[g.id]" />{{ g.label }}</h2>
        <ul>
          <li v-for="i in g.items" :key="i.id">
            <button type="button" :class="i.state" :aria-current="i.id === currentId ? 'true' : undefined" :disabled="i.state === 'saved'" @click="show(i.id)">
              <span class="queue-dot"><Check v-if="i.state === 'saved'" /><Minus v-else-if="i.state === 'skipped'" /></span>
              <span><strong>{{ FILE_KINDS[i.kind].label }}</strong><small>{{ i.state === 'saved' ? `Saved to ${i.job!.jobNo}` : i.state === 'skipped' ? 'Skipped' : i.refNo || i.file.name }}</small></span>
            </button>
          </li>
        </ul>
      </template>
      <label class="btn small more"><component :is="busy ? LoaderCircle : Plus" :class="{ spin: busy }" />Add files<input type="file" accept="application/pdf,.pdf,.eml" multiple class="file" :disabled="busy" @change="choose" /></label>
    </aside>
    <section class="preview" aria-label="The PDF"><PdfView :file="current.file"><span class="pdf-name">{{ current.file.name }}</span></PdfView></section>
    <section class="details">
      <p class="kicker"><FileText />{{ FILE_KINDS[current.kind].label }}</p>
      <h2 class="doc-title">{{ current.refNo || current.file.name }}</h2>
      <CheckDocument :key="current.id" :file="current.file" :doc="current.doc" :kind="current.kind" :ref-no="current.refNo" :problem="current.problem" :job-id="jobId"
        @saved="onSaved(current, $event)" @skip="skip(current)" />
    </section>
  </div>

  <div v-else class="finished">
    <span class="tile big" :class="{ good: saved.length }"><component :is="saved.length ? Check : Minus" /></span>
    <h2 role="status">{{ saved.length ? `${saved.length} of ${items.length} ${items.length === 1 ? 'document' : 'documents'} saved` : 'Nothing was saved' }}</h2>
    <ul v-if="savedJobs.length" class="lanes">
      <li v-for="j in savedJobs" :key="j.id"><div>
        <strong>Job {{ j.jobNo }}</strong>
        <p v-for="i in j.items" :key="i.id"><Check /> {{ itemName(i) }}</p>
        <div class="row after"><RouterLink :to="`/jobs/${j.id}`" class="btn primary small"><ClipboardList />Open job</RouterLink><RouterLink :to="`/jobs/${j.id}?tab=documents`" class="btn small"><FolderOpen />Its PDFs</RouterLink>
          <RouterLink v-if="j.costs" :to="`/jobs/${j.id}?tab=costing`" class="btn small"><Calculator />Costing</RouterLink></div>
      </div></li>
    </ul>
    <button type="button" class="btn" @click="restart"><CloudUpload />Upload more</button>
  </div>
</template>
