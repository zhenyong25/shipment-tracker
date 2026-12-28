<script setup lang="ts">
import { Check, ClipboardList, CloudUpload, Coins, FileText, LoaderCircle, Save, SkipForward } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CHARGES } from '../lib/charges'
import { parseDocument, suggestCharge, type ParsedDoc } from '../lib/documents'
import { formatDate, money, sum } from '../lib/job'
import { fieldLabel, INVOICE_KINDS, JOB_TYPES, type JobType } from '../lib/jobTypes'
import { readPdf } from '../lib/pdf'
import { matchShippingDoc, sameValue, SHIPPING_DOCS, type ShippingDocType } from '../lib/shippingDocs'
import { applyBooking, applyInvoice, applyShippingDoc, useJobStore } from '../stores/jobs'

const store = useJobStore()
const router = useRouter()

interface QueuedDoc { doc: ParsedDoc; fileName: string }

const busy = ref(false)
const saving = ref(false)
const error = ref('')
const failed = ref<string[]>([])
const saved = ref<string[]>([])
/** Documents are checked one at a time, in this order. */
const queue = ref<QueuedDoc[]>([])
const current = ref(0)
const doc = computed(() => queue.value[current.value]?.doc)
const fileName = computed(() => queue.value[current.value]?.fileName ?? '')
/** Who pays an invoice that is addressed to someone else. Has to be answered, not assumed. */
const payer = ref<'' | 'us' | 'customer'>('')
const target = ref('new')
const newType = ref<JobType>('sea_export')
const jobNo = ref('')
const picks = ref<{ chargeId: string; sure: boolean }[]>([])
const dragging = ref(false)

const targetJob = computed(() => store.byId(target.value))
const type = computed(() => targetJob.value?.type ?? newType.value)
const blNo = computed(() => (doc.value?.kind === 'booking' ? doc.value.fields.bookingNo : doc.value?.blNo) ?? '')
const match = computed(() => {
  if (doc.value?.kind === 'shipping') return matchShippingDoc(doc.value, store.jobs)
  const job = blNo.value ? store.byBlNo(blNo.value) : undefined
  return job && { job, by: 'booking or BL number' }
})
const matched = computed(() => match.value?.job)
const title = computed(() => {
  const d = doc.value!
  if (d.kind === 'booking') return `Booking ${blNo.value}`
  return d.kind === 'invoice' ? `${INVOICE_KINDS[d.source]} invoice ${d.invoiceNo}` : `${SHIPPING_DOCS[d.docType]} ${d.refNo}`
})
// While it's being saved, the invoice is already on screen in its own job.
const duplicateOf = computed(() => (doc.value?.kind === 'invoice' && !saving.value ? store.invoiceOwner(doc.value.invoiceNo) : undefined))
const seaJobs = computed(() => store.sorted.filter((j) => ['sea_export', 'sea_export_local', 'sea_import'].includes(j.type)))
/** How a value on the document compares with what the job already says. */
function compare(id: string, value: string): { text: string; bad: boolean } | undefined {
  const old = targetJob.value?.fields[id]
  if (!old) return undefined
  if (sameValue(id, old, value)) return { text: 'Agrees with the job', bad: false }
  const replaces = doc.value?.kind === 'booking' || (doc.value?.kind === 'shipping' && doc.value.docType === 'noa' && id === 'etaPod')
  return { text: `${replaces ? 'Replaces' : 'Different. Job keeps'}: ${/^\d{4}-\d{2}-\d{2}$/.test(old) ? formatDate(old) : old}`, bad: true }
}

function suggestAll() {
  const source = doc.value?.kind === 'invoice' ? doc.value.source : 'carrier'
  picks.value = doc.value?.kind === 'invoice' ? doc.value.lines.map((l) => suggestCharge(type.value, l.name, source)) : []
}

const ORDER: ShippingDocType[] = ['bl', 'noa', 'packing_list', 'form_e', 'commercial_invoice']
/** The BL opens the job, then come the documents that can be matched to it, then costs. */
const rank = ({ doc: d }: QueuedDoc) => (d.kind === 'booking' ? -1 : d.kind === 'shipping' ? ORDER.indexOf(d.docType) : ORDER.length)

function show(index: number) {
  current.value = index
  const d = doc.value
  if (!d) return
  error.value = ''
  payer.value = ''
  newType.value = d.kind === 'shipping' || (d.kind === 'invoice' && d.direction === 'import') ? 'sea_import' : 'sea_export'
  jobNo.value = store.suggestJobNo(newType.value)
  target.value = matched.value?.id ?? 'new'
  suggestAll()
}

async function open(files: File[]) {
  if (!files.length) return
  busy.value = true
  error.value = ''
  failed.value = []
  saved.value = []
  queue.value = []
  const read: QueuedDoc[] = []
  for (const file of files) {
    try {
      read.push({ doc: parseDocument(await readPdf(file)), fileName: file.name })
    } catch (e) {
      failed.value.push(`${file.name}: ${(e as Error).message}`)
    }
  }
  queue.value = read.sort((a, b) => rank(a) - rank(b))
  show(0)
  busy.value = false
}
function choose(e: Event) {
  const input = e.target as HTMLInputElement
  open([...(input.files ?? [])])
  input.value = '' // Lets the same file be chosen again.
}
function drop(e: DragEvent) {
  dragging.value = false
  if (busy.value || saving.value) return
  open([...(e.dataTransfer?.files ?? [])])
}
function changeType() {
  jobNo.value = store.suggestJobNo(newType.value)
  suggestAll()
}

async function apply() {
  if (saving.value) return
  const d = doc.value!
  const name = title.value
  saving.value = true
  try {
    if (d.kind === 'invoice') {
      store.assertNewInvoice(d.invoiceNo)
      if (picks.value.some((p) => !p.chargeId)) throw new Error('Choose a costing line for every charge.')
    }
    const change = (job: Parameters<typeof applyBooking>[0]) => {
      if (d.kind === 'booking') return applyBooking(job, d.fields, fileName.value)
      if (d.kind === 'shipping') return applyShippingDoc(job, d, fileName.value)
      const lines = d.lines.map((l, i) => ({ ...l, chargeId: picks.value[i]!.chargeId }))
      // A job opened from its invoice takes the BL number from it.
      const fields = targetJob.value ? d.fields : { ...d.fields, mblNo: d.blNo }
      applyInvoice(job, { kind: d.source, supplier: d.supplier, invoiceNo: d.invoiceNo, date: d.date, fileName: fileName.value, lines, ...(payer.value === 'customer' && { paidByCustomer: true }) }, fields, d.containers)
    }
    let id = targetJob.value?.id
    if (id) await store.update(id, change)
    else id = await store.create(newType.value, jobNo.value, change)
    saved.value.push(`${name} saved to ${store.byId(id)?.jobNo ?? 'the job'}`)
    if (current.value + 1 < queue.value.length) {
      show(current.value + 1)
      window.scrollTo({ top: 0 })
    } else if (!failed.value.length) {
      router.push({ path: `/jobs/${id}`, query: d.kind === 'invoice' ? { tab: 'costing' } : {} })
    } else queue.value = [] // Stay, so the files that couldn't be read are not missed.
  } catch (e) {
    error.value = `Not saved. ${(e as Error).message}`
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <h1>Upload document</h1>
  <p class="muted">Bookings, BLs, arrival notices, packing lists, commercial invoices and Form E fill in the job sheet. Shipping line and haulier invoices fill in the costing sheet. You check everything before it's saved.</p>

  <label class="drop" :class="{ over: dragging }" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="drop">
    <span class="tile big"><component :is="busy ? LoaderCircle : CloudUpload" :class="{ spin: busy }" /></span>
    <strong>{{ busy ? 'Reading…' : 'Choose PDFs or drop them here' }}</strong>
    <span>You can add all the documents for a shipment at once. They're read on this device and aren't sent anywhere.</span>
    <input type="file" accept="application/pdf,.pdf" multiple class="file" :disabled="busy || saving" @change="choose" />
    <span>Layouts it knows so far: Sinokor booking and invoice, CMA CGM / CNC waybill, arrival notice and invoice, Superb Logistics invoice, JinkoSolar invoice and packing list, and Chinese Form E.</span>
  </label>
  <p v-for="f in failed" :key="f" class="error gap" role="alert">{{ f }}</p>
  <ul v-if="saved.length" class="saved" role="status"><li v-for="t in saved" :key="t"><Check /> {{ t }}</li></ul>
  <p v-if="error" class="error" role="alert">{{ error }}</p>

  <form v-if="doc" :inert="saving" @submit.prevent="apply">
    <section>
      <p v-if="queue.length > 1" class="muted">Document {{ current + 1 }} of {{ queue.length }}</p>
      <h2><FileText />{{ title }}</h2>
      <p class="muted">{{ fileName }}<template v-if="doc.kind === 'invoice'"> · {{ doc.supplier }} · {{ formatDate(doc.date) }} · for BL {{ blNo || 'not found' }}</template></p>

      <p v-if="duplicateOf" class="error" role="alert">This invoice is already in job {{ duplicateOf.jobNo }}, so it can't be added again.</p>
      <p v-else-if="matched" class="notice">Matches job <strong>{{ matched.jobNo }}</strong> by its {{ match?.by }}.</p>
      <p v-else-if="doc.kind === 'invoice'" class="notice warn">No job has booking or BL number <strong>{{ blNo || '(not found)' }}</strong>. Create a job for it, or pick the right job yourself.</p>
      <p v-else-if="doc.kind === 'shipping'" class="notice" :class="{ warn: doc.docType !== 'bl' }">
        <template v-if="blNo">No job has BL number <strong>{{ blNo }}</strong> yet.</template><template v-else>No single job matches this document.</template>
        A new job will be opened, unless you pick one yourself.</p>
      <p v-else class="notice">No job has this booking number yet, so a new job sheet will be opened.</p>

      <div class="form">
        <label>Save to
          <select v-model="target" @change="suggestAll">
            <option value="new">A new job</option>
            <option v-for="j in seaJobs" :key="j.id" :value="j.id">{{ j.jobNo }} · {{ j.fields.bookingNo || j.fields.mblNo || 'no booking number' }}</option>
          </select>
        </label>
        <template v-if="target === 'new'">
          <label>Job number <input v-model="jobNo" required maxlength="40" /></label>
          <label>Job type
            <select v-model="newType" @change="changeType"><option v-for="t in (['sea_export', 'sea_export_local', 'sea_import'] as const)" :key="t" :value="t">{{ JOB_TYPES[t].label }}</option></select>
          </label>
        </template>
      </div>
      <p v-if="targetJob && matched?.id !== targetJob.id" class="notice warn">Nothing on this document ties it to job {{ targetJob.jobNo }}. Check that it's the right job.</p>
      <fieldset v-if="doc.kind === 'invoice' && doc.billedTo" class="notice warn payer">
        <legend>This invoice is addressed to {{ doc.billedTo }}. Who pays it?</legend>
        <label class="check"><input v-model="payer" type="radio" name="payer" value="us" required /> We pay it, so add it to our costs</label>
        <label class="check"><input v-model="payer" type="radio" name="payer" value="customer" required /> The customer pays it, so keep it on record only</label>
      </fieldset>
    </section>

    <section v-if="doc.kind === 'invoice'">
      <h2><Coins />Costs for the costing sheet</h2>
      <p v-if="!doc.totalMatches" class="error">The lines add up to RM {{ money(sum(doc.lines.map((l) => l.myr))) }}, but the invoice says {{ doc.statedTotal === null ? 'nothing the app could read' : `RM ${money(doc.statedTotal)}` }}. Check it against the PDF.</p>
      <div class="scroll">
        <table class="costing">
          <thead><tr><th>On the invoice</th><th>Goes to costing line</th><th class="num">Original</th><th class="num">Rate</th><th class="num">RM</th></tr></thead>
          <tbody>
            <tr v-for="(l, i) in doc.lines" :key="i">
              <td>{{ l.name }}</td>
              <td>
                <select v-model="picks[i]!.chargeId" :aria-label="`Costing line for ${l.name}`" required @change="picks[i]!.sure = true">
                  <option value="" disabled>Choose a line</option>
                  <option v-for="c in CHARGES[type]" :key="c.id" :value="c.id">{{ c.code }} {{ c.label }}</option>
                </select>
                <small v-if="!picks[i]!.sure" class="loss">No obvious match, please check</small>
              </td>
              <td class="num">{{ l.foreign === null ? '' : `${l.currency} ${money(l.foreign)}` }}</td>
              <td class="num">{{ l.foreign === null ? '' : l.rate }}</td>
              <td class="num">{{ money(l.myr) }}</td>
            </tr>
          </tbody>
          <tfoot><tr><th colspan="4">Total<template v-if="doc.totalMatches">, same as the invoice</template></th><th class="num">{{ money(sum(doc.lines.map((l) => l.myr))) }}</th></tr></tfoot>
        </table>
      </div>
    </section>

    <section>
      <h2><ClipboardList />{{ doc.kind === 'invoice' ? 'Shipment on this invoice' : 'Details for the job sheet' }}</h2>
      <dl class="facts">
        <div v-for="(value, id) in doc.fields" :key="id">
          <dt>{{ fieldLabel(type, String(id)) }}</dt>
          <dd>{{ /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : value.replace(/(\d)T(\d)/, '$1 $2') }}
            <small v-if="compare(String(id), value)" :class="{ loss: compare(String(id), value)!.bad }">{{ compare(String(id), value)!.text }}</small></dd>
        </div>
        <div v-if="doc.kind !== 'booking' && doc.containers.length"><dt>Containers</dt><dd>{{ doc.containers.join(', ') }}</dd></div>
      </dl>
      <div v-if="doc.kind === 'booking'" class="notice warn after"><strong>Not on this booking, to fill in yourself:</strong> {{ doc.missing.join(', ') }}.</div>
    </section>
    <div class="row after">
      <button class="btn primary" :disabled="saving || !!duplicateOf"><Save />{{ saving ? 'Saving…' : target === 'new' ? 'Create job' : `Save to ${targetJob?.jobNo}` }}</button>
      <button v-if="current + 1 < queue.length" type="button" class="btn" :disabled="saving" @click="show(current + 1)"><SkipForward />Skip this one</button>
      <button type="button" class="btn" :disabled="saving" @click="queue = []">Cancel</button>
    </div>
  </form>
</template>
