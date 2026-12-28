<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CHARGES } from '../lib/charges'
import { parseDocument, suggestCharge, type ParsedDoc } from '../lib/documents'
import { formatDate, money, sum } from '../lib/job'
import { fieldLabel, INVOICE_KINDS, JOB_TYPES, type JobType } from '../lib/jobTypes'
import { readPdf } from '../lib/pdf'
import { applyBooking, applyInvoice, useJobStore } from '../stores/jobs'

const store = useJobStore()
const router = useRouter()

const busy = ref(false)
const error = ref('')
const fileName = ref('')
const doc = ref<ParsedDoc>()
const target = ref('new')
const newType = ref<JobType>('sea_export')
const jobNo = ref('')
const picks = ref<{ chargeId: string; sure: boolean }[]>([])
const dragging = ref(false)

const targetJob = computed(() => store.byId(target.value))
const type = computed(() => targetJob.value?.type ?? newType.value)
const blNo = computed(() => (doc.value?.kind === 'invoice' ? doc.value.blNo : doc.value?.fields.bookingNo) ?? '')
const matched = computed(() => (blNo.value ? store.byBlNo(blNo.value) : undefined))
const duplicateOf = computed(() => (doc.value?.kind === 'invoice' ? store.invoiceOwner(doc.value.invoiceNo) : undefined))
const seaJobs = computed(() => store.sorted.filter((j) => ['sea_export', 'sea_export_local', 'sea_import'].includes(j.type)))
/** Fields where the job already says something else. */
const differs = (id: string, value: string) => {
  const old = targetJob.value?.fields[id]
  return old && old.toLowerCase() !== value.toLowerCase() ? old : ''
}

function suggestAll() {
  const source = doc.value?.kind === 'invoice' ? doc.value.source : 'carrier'
  picks.value = doc.value?.kind === 'invoice' ? doc.value.lines.map((l) => suggestCharge(type.value, l.name, source)) : []
}

async function open(file?: File) {
  if (!file) return
  busy.value = true
  error.value = ''
  doc.value = undefined
  try {
    const parsed = parseDocument(await readPdf(file))
    doc.value = parsed
    fileName.value = file.name
    newType.value = parsed.kind === 'invoice' && parsed.direction === 'import' ? 'sea_import' : 'sea_export'
    jobNo.value = store.suggestJobNo(newType.value)
    target.value = matched.value?.id ?? 'new'
    suggestAll()
  } catch (e) {
    error.value = `${file.name}: ${(e as Error).message}`
  } finally {
    busy.value = false
  }
}
function choose(e: Event) {
  const input = e.target as HTMLInputElement
  open(input.files?.[0])
  input.value = '' // Lets the same file be chosen again.
}
function drop(e: DragEvent) {
  dragging.value = false
  open(e.dataTransfer?.files[0])
}
function changeType() {
  jobNo.value = store.suggestJobNo(newType.value)
  suggestAll()
}

function apply() {
  const d = doc.value!
  try {
    if (d.kind === 'invoice') {
      store.assertNewInvoice(d.invoiceNo)
      if (picks.value.some((p) => !p.chargeId)) throw new Error('Choose a costing line for every charge.')
    }
    const change = (job: Parameters<typeof applyBooking>[0]) => {
      if (d.kind === 'booking') return applyBooking(job, d.fields, fileName.value)
      const lines = d.lines.map((l, i) => ({ ...l, chargeId: picks.value[i]!.chargeId }))
      // A job opened from its invoice takes the BL number from it.
      const fields = targetJob.value ? d.fields : { ...d.fields, mblNo: d.blNo }
      applyInvoice(job, { kind: d.source, supplier: d.supplier, invoiceNo: d.invoiceNo, date: d.date, fileName: fileName.value, lines }, fields, d.containers)
    }
    let id = targetJob.value?.id
    if (id) store.update(id, change)
    else id = store.create(newType.value, jobNo.value, change)
    router.push({ path: `/jobs/${id}`, query: d.kind === 'invoice' ? { tab: 'costing' } : {} })
  } catch (e) {
    error.value = `Not saved. ${(e as Error).message}`
  }
}
</script>

<template>
  <h1>Upload document</h1>
  <p class="muted">A booking confirmation fills in the job sheet. A shipping line or haulier invoice fills in the costing sheet. You check everything before it's saved.</p>

  <label class="drop" :class="{ over: dragging }" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="drop">
    <strong>{{ busy ? 'Reading…' : 'Choose a PDF or drop it here' }}</strong>
    <span>It's read on this device and isn't sent anywhere. It can read Sinokor bookings and invoices, and Superb Logistics invoices. Scans have to be typed in, on the job's Costing page.</span>
    <input type="file" accept="application/pdf,.pdf" :disabled="busy" @change="choose" />
  </label>
  <p v-if="error" class="error" role="alert">{{ error }}</p>

  <form v-if="doc" @submit.prevent="apply">
    <section>
      <h2>{{ doc.kind === 'booking' ? `Booking ${blNo}` : `${INVOICE_KINDS[doc.source]} invoice ${doc.invoiceNo}` }}</h2>
      <p class="muted">{{ fileName }}<template v-if="doc.kind === 'invoice'"> · {{ doc.supplier }} · {{ formatDate(doc.date) }} · for BL {{ blNo || 'not found' }}</template></p>

      <p v-if="duplicateOf" class="error" role="alert">This invoice is already in job {{ duplicateOf.jobNo }}, so it can't be added again.</p>
      <p v-else-if="matched" class="notice">Matches job <strong>{{ matched.jobNo }}</strong> by its booking or BL number.</p>
      <p v-else-if="doc.kind === 'invoice'" class="notice warn">No job has booking or BL number <strong>{{ blNo || '(not found)' }}</strong>. Create a job for it, or pick the right job yourself.</p>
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
      <p v-if="targetJob && matched?.id !== targetJob.id" class="notice warn">The number on this document ({{ blNo || 'none' }}) isn't on job {{ targetJob.jobNo }}. Check that it's the right job.</p>
    </section>

    <section v-if="doc.kind === 'invoice'">
      <h2>Costs for the costing sheet</h2>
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
      <h2>{{ doc.kind === 'booking' ? 'Details for the job sheet' : 'Shipment on this invoice' }}</h2>
      <dl class="facts">
        <div v-for="(value, id) in doc.fields" :key="id">
          <dt>{{ fieldLabel('sea_export', String(id)) }}</dt>
          <dd>{{ /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : value.replace(/(\d)T(\d)/, '$1 $2') }}
            <small v-if="differs(String(id), value)" class="loss">{{ doc.kind === 'booking' ? 'Replaces' : 'Job keeps' }}: {{ differs(String(id), value) }}</small></dd>
        </div>
        <div v-if="doc.kind === 'invoice' && doc.containers.length"><dt>Containers</dt><dd>{{ doc.containers.join(', ') }}</dd></div>
      </dl>
      <div v-if="doc.kind === 'booking'" class="notice warn after"><strong>Not on this booking, to fill in yourself:</strong> {{ doc.missing.join(', ') }}.</div>
    </section>
    <div class="row after">
      <button class="btn primary" :disabled="!!duplicateOf">{{ target === 'new' ? 'Create job' : `Save to ${targetJob?.jobNo}` }}</button>
      <button type="button" class="btn" @click="doc = undefined">Cancel</button>
    </div>
  </form>
</template>
