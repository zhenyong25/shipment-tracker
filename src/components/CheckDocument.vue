<script setup lang="ts">
import { ClipboardList, Coins, FileCheck2, FileText, Paperclip, Save, SkipForward } from '@lucide/vue'
import { computed, ref } from 'vue'
import { CHARGES } from '../lib/charges'
import { suggestCharge, type ParsedDoc } from '../lib/documents'
import { FILE_GROUPS, FILE_KINDS, files, sha256, type FileGroup, type FileKind, type StoredFile } from '../lib/files'
import { customer, formatDate, money, newJob, sum, toDateString, type Job } from '../lib/job'
import { creditCheck } from '../lib/creditCheck'
import { fieldLabel, JOB_TYPE_IDS, JOB_TYPES, type JobType } from '../lib/jobTypes'
import { matchShippingDoc, sameValue } from '../lib/shippingDocs'
import { addFile, applyBooking, applyInvoice, applyShippingDoc, useJobStore } from '../stores/jobs'

/** Checks one PDF, fills in its job, and stores it. */
const props = defineProps<{ file: File; doc?: ParsedDoc; kind: FileKind; refNo: string; problem?: string; jobId?: string }>()
const emit = defineEmits<{ saved: [job: { id: string; jobNo: string; kind: FileKind }]; skip: [] }>()
const store = useJobStore()

const { doc } = props
const SEA: JobType[] = ['sea_export', 'sea_export_local', 'sea_import']
const saving = ref(false)
const error = ref('')

const blNo = (doc?.kind === 'booking' ? doc.fields.bookingNo : doc?.blNo) ?? ''
const match = computed(() => {
  if (doc?.kind === 'shipping') return matchShippingDoc(doc, store.jobs)
  const job = blNo ? store.byBlNo(blNo) : undefined
  return job && { job, by: 'booking or BL number' }
})
const matched = computed(() => match.value?.job)
// While it's being saved, the invoice is already on screen in its own job.
const duplicateOf = computed(() => (doc?.kind === 'invoice' && !saving.value ? store.invoiceOwner(doc.invoiceNo) : undefined))

/** Whether to fill in the job from the document, or only keep the PDF. */
const fill = ref(!!doc && !duplicateOf.value)
const kind = ref<FileKind>(props.kind)
const refNo = ref(props.refNo)
const jobs = computed(() => (fill.value && doc?.kind !== 'invoice' ? store.sorted.filter((j) => SEA.includes(j.type)) : store.sorted))
const types = computed(() => (fill.value ? SEA : JOB_TYPE_IDS))

const asked = jobs.value.find((j) => j.id === props.jobId)?.id
const target = ref(duplicateOf.value?.id ?? matched.value?.id ?? asked ?? (doc ? 'new' : ''))
const newType = ref<JobType>(doc?.kind === 'shipping' || (doc?.kind === 'invoice' && doc.direction === 'import') ? 'sea_import' : 'sea_export')
const jobNo = ref(store.suggestJobNo(newType.value))
const targetJob = computed(() => store.byId(target.value))
const type = computed(() => targetJob.value?.type ?? newType.value)
/** Who pays an invoice that is addressed to someone else. Has to be answered, not assumed. */
const payer = ref<'' | 'us' | 'customer'>('')
const picks = ref<{ chargeId: string; sure: boolean }[]>([])

function suggestAll() {
  picks.value = doc?.kind === 'invoice' ? doc.lines.map((l) => suggestCharge(type.value, l.name, doc.source)) : []
}
suggestAll()
function changeType() {
  jobNo.value = store.suggestJobNo(newType.value)
  suggestAll()
}
function setFill(on: boolean) {
  fill.value = on
  if (targetJob.value && !jobs.value.includes(targetJob.value)) target.value = matched.value?.id ?? 'new'
  if (!types.value.includes(newType.value)) { newType.value = 'sea_export'; changeType() }
}

/** How a value on the document compares with what the job already says. */
function compare(id: string, value: string): { text: string; bad: boolean } | undefined {
  const old = targetJob.value?.fields[id]
  if (!old) return undefined
  if (sameValue(id, old, value)) return { text: 'Agrees with the job', bad: false }
  const replaces = doc?.kind === 'booking' || (doc?.kind === 'shipping' && doc.docType === 'noa' && id === 'etaPod')
  return { text: `${replaces ? 'Replaces' : 'Different. Job keeps'}: ${/^\d{4}-\d{2}-\d{2}$/.test(old) ? formatDate(old) : old}`, bad: true }
}
const facts = computed(() => (doc ? [
  ...(doc.kind !== 'invoice' && doc.date ? [{ id: 'date', label: 'Document date', note: undefined, value: formatDate(doc.date) }] : []),
  ...Object.entries(doc.fields).map(([id, value]) => ({
  id, label: fieldLabel(type.value, id), note: compare(id, value),
  value: /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : value.replace(/(\d)T(\d)/, '$1 $2'),
  }))] : []))

const kindsIn = (group: FileGroup) => (Object.keys(FILE_KINDS) as FileKind[]).filter((k) => FILE_KINDS[k].group === group)

async function save() {
  if (saving.value) return
  if (!targetJob.value && fill.value && doc && !(await creditCheck(customer({ ...newJob(newType.value, ''), fields: { ...doc.fields } })))) return
  saving.value = true
  error.value = ''
  let stored = ''
  try {
    if (fill.value && doc?.kind === 'invoice') {
      store.assertNewInvoice(doc.invoiceNo)
      if (picks.value.some((p) => !p.chargeId)) throw new Error('Choose a costing line for every charge.')
    }
    if (!targetJob.value) store.checkJobNo(jobNo.value)
    const hash = await sha256(props.file)
    const entry: StoredFile = { id: crypto.randomUUID(), kind: kind.value, refNo: refNo.value.trim(), name: props.file.name, size: props.file.size, hash, date: toDateString(new Date()) }
    const existing = !!targetJob.value
    // A job opened from its invoice takes the BL number from it.
    const change = (job: Job) => {
      if (fill.value && doc) {
        if (doc.kind === 'booking') applyBooking(job, doc.fields, props.file.name, doc.date)
        else if (doc.kind === 'shipping') applyShippingDoc(job, doc, props.file.name)
        else {
          const lines = doc.lines.map((l, i) => ({ ...l, chargeId: picks.value[i]!.chargeId }))
          applyInvoice(job, { kind: doc.source, supplier: doc.supplier, invoiceNo: doc.invoiceNo, date: doc.date, fileName: props.file.name, lines, ...(payer.value === 'customer' && { paidByCustomer: true }) },
            existing ? doc.fields : { ...doc.fields, mblNo: doc.blNo }, doc.containers)
        }
      }
      addFile(job, entry)
    }
    // The PDF goes first, so a job never lists a file that isn't there.
    if (!targetJob.value?.files?.some((f) => f.hash === hash)) {
      await files.put(entry.id, props.file)
      stored = entry.id
    }
    let id = targetJob.value?.id
    if (id) await store.update(id, change)
    else id = await store.create(newType.value, jobNo.value, change)
    emit('saved', { id, jobNo: store.byId(id)?.jobNo ?? jobNo.value, kind: kind.value })
  } catch (e) {
    if (stored) files.remove(stored).catch(() => {}) // Nothing refers to it.
    error.value = `Not saved. ${(e as Error).message}`
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="check-doc" :inert="saving" @submit.prevent="save">
    <div v-if="doc" class="modes" role="group" aria-label="What to do with this document">
      <button type="button" :aria-pressed="fill" :disabled="!!duplicateOf" @click="setFill(true)"><FileCheck2 /><strong>Fill in the job</strong><small>{{ FILE_GROUPS[FILE_KINDS[props.kind].group].fills }}, and keeps the PDF</small></button>
      <button type="button" :aria-pressed="!fill" @click="setFill(false)"><Paperclip /><strong>Only keep the PDF</strong><small>Changes nothing else in the job</small></button>
    </div>
    <p v-if="duplicateOf" class="notice">This invoice is already in the costing of job <strong>{{ duplicateOf.jobNo }}</strong>, so only the PDF will be added.</p>
    <p v-if="problem" class="notice warn">{{ problem }}</p>

    <section>
      <h2><ClipboardList />Which job is it for?</h2>
      <p v-if="matched && !duplicateOf" class="notice">Matches job <strong>{{ matched.jobNo }}</strong> by its {{ match?.by }}.</p>
      <p v-else-if="doc && fill" class="notice" :class="{ warn: doc.kind !== 'booking' && !(doc.kind === 'shipping' && doc.docType === 'bl') }">
        <template v-if="blNo">No job has {{ doc.kind === 'booking' ? 'booking' : 'BL' }} number <strong>{{ blNo }}</strong> yet.</template><template v-else>No single job matches this document.</template>
        Open a new job, or pick one yourself.</p>
      <div class="form">
        <label class="wide">Save to
          <select v-model="target" required @change="suggestAll">
            <option value="" disabled>Choose a job</option>
            <option value="new">A new job</option>
            <option v-for="j in jobs" :key="j.id" :value="j.id">{{ [j.jobNo, j.fields.bookingNo || j.fields.mblNo, customer(j)].filter(Boolean).join(' · ') }}</option>
          </select>
        </label>
        <template v-if="target === 'new'">
          <label>Job number <input v-model="jobNo" required maxlength="40" /></label>
          <label>Job type
            <select v-model="newType" @change="changeType"><option v-for="t in types" :key="t" :value="t">{{ JOB_TYPES[t].label }}</option></select>
          </label>
        </template>
      </div>
      <p v-if="fill && targetJob && matched?.id !== targetJob.id" class="notice warn">Nothing on this document ties it to job {{ targetJob.jobNo }}. Check that it's the right job.</p>
    </section>

    <section v-if="!fill">
      <h2><FileText />What is it?</h2>
      <div class="form">
        <label>Kind
          <select v-model="kind"><optgroup v-for="(g, id) in FILE_GROUPS" :key="id" :label="g.label"><option v-for="k in kindsIn(id)" :key="k" :value="k">{{ FILE_KINDS[k].label }}</option></optgroup></select>
        </label>
        <label>Its number, if it has one <input v-model="refNo" maxlength="60" /></label>
      </div>
      <p v-if="!duplicateOf && FILE_KINDS[kind].group === 'invoice'" class="muted after">Its costs aren't added by this. After saving, enter them under Costing.</p>
    </section>

    <section v-if="fill && doc?.kind === 'invoice'">
      <h2><Coins />Costs for the costing sheet</h2>
      <p class="muted">{{ doc.supplier }} · {{ formatDate(doc.date) }}</p>
      <p v-if="!doc.totalMatches" class="error">The lines add up to RM {{ money(sum(doc.lines.map((l) => l.myr))) }}, but the invoice says {{ doc.statedTotal === null ? 'nothing the app could read' : `RM ${money(doc.statedTotal)}` }}. Check it against the PDF.</p>
      <fieldset v-if="doc.billedTo" class="notice warn payer">
        <legend>This invoice is addressed to {{ doc.billedTo }}. Who pays it?</legend>
        <label class="check"><input v-model="payer" type="radio" name="payer" value="us" required /> We pay it, so add it to our costs</label>
        <label class="check"><input v-model="payer" type="radio" name="payer" value="customer" required /> The customer pays it, so keep it on record only</label>
      </fieldset>
      <ul class="lines">
        <li v-for="(l, i) in doc.lines" :key="i" :class="{ unsure: !picks[i]!.sure }">
          <span>{{ l.name }}<small v-if="l.foreign !== null">{{ l.currency }} {{ money(l.foreign) }} × {{ l.rate }}</small></span>
          <strong>{{ money(l.myr) }}</strong>
          <select v-model="picks[i]!.chargeId" :aria-label="`Costing line for ${l.name}`" required @change="picks[i]!.sure = true">
            <option value="" disabled>Choose a costing line</option>
            <option v-for="c in CHARGES[type]" :key="c.id" :value="c.id">{{ c.code }} {{ c.label }}</option>
          </select>
          <small v-if="!picks[i]!.sure" class="loss">No obvious match, please check</small>
        </li>
        <li class="total"><span>Total<template v-if="doc.totalMatches">, same as the invoice</template></span><strong>RM {{ money(sum(doc.lines.map((l) => l.myr))) }}</strong></li>
      </ul>
    </section>

    <section v-if="fill && doc">
      <h2><ClipboardList />{{ doc.kind === 'invoice' ? 'Shipment on this invoice' : 'Details for the job sheet' }}</h2>
      <dl class="facts">
        <div v-for="x in facts" :key="x.id"><dt>{{ x.label }}</dt><dd>{{ x.value }}<small v-if="x.note" :class="{ loss: x.note.bad }">{{ x.note.text }}</small></dd></div>
        <div v-if="doc.kind !== 'booking' && doc.containers.length"><dt>Containers</dt><dd>{{ doc.containers.join(', ') }}</dd></div>
      </dl>
      <p v-if="doc.kind === 'booking'" class="notice warn after"><strong>Not on this booking, to fill in yourself:</strong> {{ doc.missing.join(', ') }}.</p>
    </section>

    <div class="save-bar">
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="btn primary" :disabled="saving"><Save />{{ saving ? 'Saving…' : target === 'new' ? 'Create job and save' : targetJob ? `Save to ${targetJob.jobNo}` : 'Save' }}</button>
      <button type="button" class="btn" :disabled="saving" @click="emit('skip')"><SkipForward />Skip</button>
    </div>
  </form>
</template>
