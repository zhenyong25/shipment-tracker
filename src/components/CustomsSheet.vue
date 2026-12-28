<script setup lang="ts">
import { BadgeCheck, Calculator, Check, ClipboardCopy, Download, FileInput, Landmark, ListChecks, Package, Plus, Stamp, Trash2, TriangleAlert } from '@lucide/vue'
import { computed, ref } from 'vue'
import { ask } from '../lib/confirm'
import { AGENCIES, asCsv, asTabs, declarationTable, duties, dutyCharges, fillFromSheet, FORMS, gaps, hasDuty, hasSalesTax, permitProblems, type Customs, type CustomsForm, type Goods } from '../lib/customs'
import { download } from '../lib/files'
import { money, type Job } from '../lib/job'
import { isImport } from '../lib/jobTypes'
import { vSavedValue } from '../lib/savedValue'

const props = defineProps<{ job: Job; save: (change: (job: Job) => void) => void }>()
const c = computed(() => props.job.customs)
const totals = computed(() => (c.value ? duties(c.value) : undefined))
const missing = computed(() => gaps(props.job))
const permits = computed(() => permitProblems(props.job))
const costs = computed(() => (totals.value && isImport(props.job.type) ? dutyCharges(props.job.type, totals.value) : []))
const costed = computed(() => costs.value.length > 0 && costs.value.every((x) => props.job.charges[x.id]?.planned === x.planned))
const copied = ref(false)
const error = ref('')

type Head = Exclude<keyof Customs, 'goods' | 'form'>
const NUMBERS = ['rate', 'freight', 'insurance', 'quantity', 'value', 'duty', 'excise', 'tax']
/** Puts what was typed in an object, or takes the key out when the box is empty. */
function put(o: object, key: string, e: Event) {
  const value = (e.target as HTMLInputElement).value.trim()
  const known = value !== '' && (!NUMBERS.includes(key) || Number(value) >= 0)
  if (known) (o as Record<string, unknown>)[key] = NUMBERS.includes(key) ? Number(value) : key === 'currency' ? value.toUpperCase() : value
  else delete (o as Record<string, unknown>)[key]
}
/** Steps that are certainly done once a date is entered. */
const TICKS: Partial<Record<Head, string>> = { submittedOn: 'im_k1', dutyPaidOn: 'im_duty' }
function set(key: Head, e: Event) {
  props.save((job) => {
    if (!job.customs) throw new Error('Someone else removed this declaration.')
    put(job.customs, key, e)
    const [date, step] = [job.customs[key], TICKS[key]]
    if (date && step && isImport(job.type)) job.steps[step] ??= String(date)
    if (date && key === 'submittedOn' && job.customs.form === 'K2' && job.type.startsWith('sea')) job.docs.K2 ??= String(date)
  })
}
function setGoods(id: string, key: Exclude<keyof Goods, 'id'>, e: Event) {
  props.save((job) => {
    const goods = job.customs?.goods.find((g) => g.id === id)
    if (!goods) throw new Error('Someone else removed these goods.')
    put(goods, key, e)
  })
}
const setForm = (e: Event) => props.save((job) => { if (job.customs) job.customs.form = (e.target as HTMLSelectElement).value as CustomsForm })
function addGoods() {
  const id = crypto.randomUUID()
  props.save((job) => { if (job.customs && !job.customs.goods.some((g) => g.id === id)) job.customs.goods.push({ id }) })
}
const removeGoods = (id: string) => props.save((job) => { if (job.customs) job.customs.goods = job.customs.goods.filter((g) => g.id !== id) })
async function removeAll() {
  if (await ask('Remove the customs details?', 'The goods, duty and permits of this job are taken off. The steps and documents stay.', 'Remove')) props.save((job) => { delete job.customs })
}
const toCosting = () => {
  const list = costs.value
  props.save((job) => {
    for (const { id, planned } of list) {
      const entry = { ...job.charges[id], planned }
      delete entry.per
      job.charges[id] = entry
    }
  })
}
async function copy() {
  error.value = ''
  try {
    await navigator.clipboard.writeText(asTabs(declarationTable(props.job)))
    copied.value = true
    window.setTimeout(() => (copied.value = false), 2500)
  } catch {
    error.value = "This browser doesn't allow copying. Download the file instead."
  }
}
const toExcel = () => download(new Blob([asCsv(declarationTable(props.job))], { type: 'text/csv' }), `${c.value!.form} ${props.job.jobNo}.csv`.replace(/[^\p{L}\p{N} ._-]+/gu, '-'))
</script>

<template>
  <div v-if="!c" class="empty">
    <span class="tile"><Stamp /></span><h2>No customs details yet</h2>
    <p>Keep the HS codes, duty, tax and permits with the job. What is already on the job sheet is filled in for you.</p>
    <button type="button" class="btn primary" @click="save(fillFromSheet)"><Plus />Start the declaration</button>
  </div>
  <template v-else>
    <div class="customs-status">
      <section class="panel">
        <h2><Calculator />{{ hasDuty(c) ? 'Duty and tax, estimated' : 'Value' }}</h2>
        <dl class="sums">
          <div><dt>{{ hasSalesTax(c) ? 'CIF value' : 'Value' }}</dt><dd>RM {{ money(totals!.value) }}</dd></div>
          <template v-if="hasDuty(c)"><div><dt>{{ c.form === 'K2' ? 'Export duty' : 'Import duty' }}</dt><dd>RM {{ money(totals!.duty) }}</dd></div>
            <div v-if="totals!.excise"><dt>Excise duty</dt><dd>RM {{ money(totals!.excise) }}</dd></div>
            <div v-if="hasSalesTax(c)"><dt>Sales tax</dt><dd>RM {{ money(totals!.tax) }}</dd></div>
            <div class="sum-total"><dt>To pay</dt><dd>RM {{ money(totals!.toPay) }}</dd></div></template>
        </dl>
        <p v-if="hasDuty(c)" class="muted">{{ totals!.partial ? 'Not complete yet: something it depends on is missing. ' : '' }}Customs decides the final amount.</p>
        <button v-if="costs.length && !totals!.partial" type="button" class="btn small" :disabled="costed" @click="toCosting"><component :is="costed ? Check : Landmark" />{{ costed ? 'On the costing sheet' : 'Put on the costing sheet as planned' }}</button>
      </section>
      <section class="panel">
        <h2><ListChecks />{{ missing.length ? 'Still needed' : 'Ready to declare' }}</h2>
        <p v-if="!missing.length" class="clear"><BadgeCheck />Nothing is missing. Type or paste it into Dagang Net or uCustoms.</p>
        <ul v-else class="gaps"><li v-for="g in missing" :key="g" :class="{ loss: permits.includes(g) }"><TriangleAlert v-if="permits.includes(g)" />{{ g }}</li></ul>
        <div class="row after"><button type="button" class="btn small" @click="copy"><component :is="copied ? Check : ClipboardCopy" />{{ copied ? 'Copied' : 'Copy everything' }}</button><button type="button" class="btn small" @click="toExcel"><Download />For Excel</button></div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </section>
    </div>

    <section class="panel">
      <div class="head"><h2><Stamp />Declaration</h2><button type="button" class="btn small" @click="save(fillFromSheet)"><FileInput />Fill empty boxes from the job sheet</button></div>
      <div class="form">
        <label class="wide">Form <select v-saved-value="c.form" @change="setForm"><option v-for="(label, id) in FORMS" :key="id" :value="id">{{ label }}</option></select></label>
        <label>Customs station <input v-saved-value="c.station" maxlength="80" @change="set('station', $event)" /></label>
        <label>Declaration no <input v-saved-value="c.declarationNo" maxlength="60" @change="set('declarationNo', $event)" /></label>
        <label>Submitted on <input type="date" v-saved-value="c.submittedOn" @change="set('submittedOn', $event)" /></label>
        <template v-if="hasDuty(c)"><label>Duty paid on <input type="date" v-saved-value="c.dutyPaidOn" @change="set('dutyPaidOn', $event)" /></label>
          <label>Receipt no <input v-saved-value="c.receiptNo" maxlength="60" @change="set('receiptNo', $event)" /></label></template>
        <label>Released on <input type="date" v-saved-value="c.releasedOn" @change="set('releasedOn', $event)" /></label>
        <label>Currency of the invoice <input v-saved-value="c.currency" maxlength="3" placeholder="USD" @change="set('currency', $event)" /></label>
        <label v-if="c.currency !== 'MYR' && c.currency !== 'RM'">Customs exchange rate <input type="number" min="0" step="0.0001" v-saved-value="c.rate" @change="set('rate', $event)" /></label>
        <template v-if="hasSalesTax(c)">
          <label>The value is <select v-saved-value="c.basis" @change="set('basis', $event)"><option value="">Not set</option><option value="FOB">FOB, without freight and insurance</option><option value="CIF">CIF, with freight and insurance</option></select></label>
          <template v-if="c.basis !== 'CIF'"><label>Freight (RM) <input type="number" min="0" step="0.01" v-saved-value="c.freight" @change="set('freight', $event)" /></label>
            <label>Insurance (RM) <input type="number" min="0" step="0.01" v-saved-value="c.insurance" @change="set('insurance', $event)" /></label></template>
        </template>
      </div>
    </section>

    <section v-for="(g, i) in c.goods" :key="g.id" class="panel">
      <div class="head"><h2><Package />{{ g.description || `Goods ${i + 1}` }}</h2><button type="button" class="icon-btn danger" title="Remove" :aria-label="`Remove goods ${i + 1}`" @click="removeGoods(g.id)"><Trash2 /></button></div>
      <div class="form">
        <label class="wide">Description <input v-saved-value="g.description" maxlength="300" @change="setGoods(g.id, 'description', $event)" /></label>
        <label>HS code (10 digits) <input v-saved-value="g.hsCode" maxlength="20" @change="setGoods(g.id, 'hsCode', $event)" /></label>
        <label>Country of origin <input v-saved-value="g.origin" maxlength="60" @change="setGoods(g.id, 'origin', $event)" /></label>
        <label>Value ({{ c.currency || 'currency not set' }}) <input type="number" min="0" step="0.01" v-saved-value="g.value" @change="setGoods(g.id, 'value', $event)" /></label>
        <label>Quantity <input type="number" min="0" step="0.001" v-saved-value="g.quantity" @change="setGoods(g.id, 'quantity', $event)" /></label>
        <label>Unit <input v-saved-value="g.unit" maxlength="20" placeholder="PCS or KGM" @change="setGoods(g.id, 'unit', $event)" /></label>
        <label v-if="hasDuty(c)">{{ c.form === 'K2' ? 'Export duty' : 'Import duty' }} (%) <input type="number" min="0" step="0.01" v-saved-value="g.duty" @change="setGoods(g.id, 'duty', $event)" /></label>
        <template v-if="hasSalesTax(c)"><label>Excise duty (%) <input type="number" min="0" step="0.01" v-saved-value="g.excise" placeholder="Usually none" @change="setGoods(g.id, 'excise', $event)" /></label>
          <label>Sales tax (%) <input type="number" min="0" step="0.01" v-saved-value="g.tax" @change="setGoods(g.id, 'tax', $event)" /></label></template>
        <label>Permit <select v-saved-value="g.permit" @change="setGoods(g.id, 'permit', $event)"><option value="">Not checked yet</option><option value="no">Not needed</option><option value="yes">Needed</option></select></label>
        <template v-if="g.permit === 'yes'">
          <label>Agency <input v-saved-value="g.agency" list="agencies" maxlength="80" @change="setGoods(g.id, 'agency', $event)" /></label>
          <label>Permit no <input v-saved-value="g.permitNo" maxlength="60" @change="setGoods(g.id, 'permitNo', $event)" /></label>
          <label>Valid until <input type="date" v-saved-value="g.permitUntil" @change="setGoods(g.id, 'permitUntil', $event)" /></label>
        </template>
      </div>
    </section>
    <datalist id="agencies"><option v-for="a in AGENCIES" :key="a" :value="a" /></datalist>
    <div class="row after"><button type="button" class="btn" @click="addGoods"><Plus />Add goods</button><button type="button" class="btn danger" @click="removeAll"><Trash2 />Remove customs details</button></div>
  </template>
</template>
