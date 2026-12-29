<script setup lang="ts">
import { BadgeCheck, Coins, Divide, Eye, ListFilter, Pencil, ReceiptText, Signature, Trash2, Undo2, Upload } from '@lucide/vue'
import { computed, ref } from 'vue'
import { CHARGES, type ChargeRow } from '../lib/charges'
import { cargoTotals, containerCounts, quantityOf, UNIT_IDS, UNITS, type PerUnit, type Unit } from '../lib/cargo'
import { ask } from '../lib/confirm'
import { FILE_KINDS, viewing } from '../lib/files'
import EinvoicePanel from './EinvoicePanel.vue'
import InvoiceForm from './InvoiceForm.vue'
import { formatDate, invoiceKind, invoiceLinesFor, invoiceTotal, money, overPlan, sum, toDateString, type ChargeEntry, type Job } from '../lib/job'
import { INVOICE_KINDS, JOB_TYPES } from '../lib/jobTypes'
import { vSavedValue } from '../lib/savedValue'
import { removeInvoice } from '../stores/jobs'

const props = defineProps<{ job: Job; save: (change: (job: Job) => void) => void }>()

const usd = computed(() => JOB_TYPES[props.job.type].usd)
const overBy = computed(() => new Map(overPlan(props.job).map((o) => [o.chargeId, o.over])))
const rows = computed(() => CHARGES[props.job.type].map((row) => ({ row, entry: props.job.charges[row.id] ?? {}, lines: invoiceLinesFor(props.job, row.id) })))
const isUsed = (r: { entry: ChargeEntry; lines: unknown[] }) => r.lines.length > 0 || Object.keys(r.entry).length > 0
const adding = ref(false)
const showAll = ref(!rows.value.some(isUsed))
const shown = computed(() => (showAll.value ? rows.value : rows.value.filter(isUsed)))

const isNewSection = (i: number) => i === 0 || shown.value[i]!.row.section !== shown.value[i - 1]!.row.section

function parse(e: Event): number | undefined {
  const { value } = e.target as HTMLInputElement
  return value === '' ? undefined : Number(value)
}
function setEntry(row: ChargeRow, key: keyof ChargeEntry, e: Event) {
  const value = parse(e)
  props.save((job) => {
    const entry = { ...job.charges[row.id], [key]: value }
    if (value === undefined) delete entry[key]
    if (Object.keys(entry).length) job.charges[row.id] = entry
    else delete job.charges[row.id]
  })
}
/** The row whose price per unit is open. */
const perRow = ref('')
const cargo = computed(() => cargoTotals(props.job))
const containers = computed(() => containerCounts(props.job))
const quantity = (unit: Unit) => quantityOf(unit, cargo.value, containers.value)
const perUnit = (entry: ChargeEntry): PerUnit => entry.per ?? { unit: containers.value.all ? 'container' : 'shipment' }
function setPer(row: ChargeRow, change: (per: PerUnit) => void) {
  const start = perUnit(props.job.charges[row.id] ?? {})
  props.save((job) => {
    const entry = { ...job.charges[row.id], per: { ...(job.charges[row.id]?.per ?? start) } }
    change(entry.per)
    job.charges[row.id] = entry
  })
}
function setPerPrice(row: ChargeRow, key: 'plan' | 'sell', e: Event) {
  const value = parse(e)
  setPer(row, (per) => { if (value === undefined) delete per[key]; else per[key] = value })
}
/** The amounts stay, and can be typed in again. */
function endPer(row: ChargeRow) {
  perRow.value = ''
  props.save((job) => {
    const entry = { ...job.charges[row.id] }
    delete entry.per
    if (Object.keys(entry).length) job.charges[row.id] = entry
    else delete job.charges[row.id]
  })
}
/** Whether an amount follows from a price per unit, so that it isn't typed in. */
const worked = (entry: ChargeEntry, key: keyof ChargeEntry) =>
  !!entry.per && ((key === 'planned' && entry.per.plan !== undefined) || ((key === 'amount' || key === 'amountUsd') && entry.per.sell !== undefined))
function setRate(e: Event) {
  const value = parse(e)
  props.save((job) => (job.fxRate = value))
}
const pdfOf = (no: string) => props.job.files?.find((f) => FILE_KINDS[f.kind].group === 'invoice' && f.refNo.toLowerCase() === no.trim().toLowerCase())
async function confirmRemove(no: string) {
  if (await ask(`Remove invoice ${no}?`, 'Its costs are taken off this job too.', 'Remove invoice')) props.save((job) => removeInvoice(job, no))
}
function setPaid(no: string, paid: boolean) {
  props.save((job) => {
    const invoice = job.invoices.find((i) => i.invoiceNo === no)
    if (!invoice) throw new Error('Someone else removed this invoice.')
    if (paid) invoice.paidOn ??= toDateString(new Date())
    else delete invoice.paidOn
  })
}
const hasTax = computed(() => CHARGES[props.job.type].some((c) => c.tax))
function setName(id: string, e: Event) {
  const value = (e.target as HTMLInputElement).value.trim()
  props.save((job) => {
    if (value) job.fields[id] = value
    else delete job.fields[id]
  })
}
const columns = computed(() =>
  usd.value
    ? ([['planned', 'Planned (RM)'], ['cost', 'Cost (RM)'], ['amount', 'Amount (RM)'], ['costUsd', 'Cost (USD)'], ['amountUsd', 'Amount (USD)']] as const)
    : ([['planned', 'Planned (RM)'], ['cost', 'Cost (RM)'], ['amount', 'Amount (RM)']] as const),
)
</script>

<template>
  <EinvoicePanel v-if="job.bill" :job="job" />
  <section>
    <div class="head">
      <h2><ReceiptText />Supplier invoices</h2>
      <div class="row">
        <RouterLink :to="`/upload?job=${job.id}`" class="btn"><Upload />Upload PDF</RouterLink>
        <button v-if="!adding" type="button" class="btn" @click="adding = true"><Pencil />Enter by hand</button>
      </div>
    </div>
    <InvoiceForm v-if="adding" :job="job" @close="adding = false" />
    <p v-if="!job.invoices.length && !adding" class="muted">None yet.</p>
    <ul v-if="job.invoices.length" class="invoices">
      <li v-for="inv in job.invoices" :key="inv.invoiceNo">
        <span><strong>{{ inv.invoiceNo }}</strong> · {{ formatDate(inv.date) }} · RM {{ money(invoiceTotal(inv)) }}<small>{{ INVOICE_KINDS[invoiceKind(inv)] }}<template v-if="inv.supplier">: {{ inv.supplier }}</template> · {{ inv.fileName || 'entered by hand' }}</small>
          <small v-if="inv.paidByCustomer"><strong>Paid by the customer, so not in your costs</strong></small></span>
        <span class="file-tools"><template v-if="!inv.paidByCustomer"><span v-if="inv.paidOn" class="badge done"><BadgeCheck />Paid {{ formatDate(inv.paidOn) }}</span><button v-if="inv.paidOn" type="button" class="icon-btn" title="Not paid yet" :aria-label="`Mark invoice ${inv.invoiceNo} as not paid`" @click="setPaid(inv.invoiceNo, false)"><Undo2 /></button><button v-else type="button" class="btn small" :aria-label="`Mark invoice ${inv.invoiceNo} as paid`" @click="setPaid(inv.invoiceNo, true)">Mark paid</button></template>
        <button v-if="pdfOf(inv.invoiceNo)" type="button" class="icon-btn" title="View PDF" :aria-label="`View PDF of invoice ${inv.invoiceNo}`" @click="viewing = pdfOf(inv.invoiceNo)"><Eye /></button>
        <button type="button" class="icon-btn danger" :aria-label="`Remove invoice ${inv.invoiceNo}`" title="Remove" @click="confirmRemove(inv.invoiceNo)"><Trash2 /></button></span>
      </li>
    </ul>
  </section>

  <section>
    <div class="head">
      <div>
        <h2><Coins />Charges</h2>
        <p class="muted">Planned is what you expect to pay. It counts as the cost until the real cost is in. Amount is what you bill the customer.</p>
      </div>
      <label v-if="usd" class="rate">USD to RM rate for this job
        <input type="number" step="0.0001" min="0" v-saved-value="job.fxRate" @change="setRate" /></label>
      <button type="button" class="btn" @click="showAll = !showAll"><ListFilter />{{ showAll ? 'Show used charges only' : `Show all ${rows.length} charges` }}</button>
    </div>
    <p v-if="!shown.length" class="muted">No charges entered yet.</p>
    <div v-else class="scroll">
      <table class="costing">
        <thead><tr><th>Code</th><th>Charge</th><th v-if="hasTax">Tax code</th><th v-for="[, label] in columns" :key="label" class="num">{{ label }}</th></tr></thead>
        <tbody>
          <template v-for="(r, i) in shown" :key="r.row.id">
            <tr v-if="isNewSection(i)" class="section"><th :colspan="(hasTax ? 3 : 2) + columns.length">{{ r.row.section }}</th></tr>
            <tr>
              <td class="code">{{ r.row.code }}</td>
              <td>{{ r.row.label }} <button type="button" class="link per-btn" :aria-expanded="perRow === r.row.id" @click="perRow = perRow === r.row.id ? '' : r.row.id"><Divide />{{ r.entry.per ? `Per ${UNITS[r.entry.per.unit].short}` : 'Price per unit' }}</button><small v-if="r.row.note">{{ r.row.note }}</small>
                <small v-for="(l, n) in r.lines" :key="n">
                  {{ l.name }}: <template v-if="l.foreign !== null">{{ l.currency }} {{ money(l.foreign) }} × {{ l.rate }} = </template>RM {{ money(l.myr) }}
                </small>
              </td>
              <td v-if="hasTax">{{ r.row.tax }}</td>
              <td v-for="[key, label] in columns" :key="key" class="num">
                <strong v-if="key === 'cost' && r.lines.length" class="from-invoice">{{ money(sum(r.lines.map((l) => l.myr))) }}</strong>
                <input type="number" step="0.01" :aria-label="`${r.row.label}, ${key === 'cost' && r.lines.length ? 'extra ' : ''}${label}`"
                  :placeholder="key === 'cost' && r.lines.length ? 'Extra' : ''" v-saved-value="r.entry[key]" :disabled="worked(r.entry, key)" :title="worked(r.entry, key) ? 'Worked out from the price per unit' : undefined" @change="setEntry(r.row, key, $event)" />
                <small v-if="key === 'cost' && overBy.has(r.row.id)" class="loss">{{ money(overBy.get(r.row.id)!) }} over plan</small>
              </td>
            </tr>
            <tr v-if="perRow === r.row.id" class="per-row"><td :colspan="(hasTax ? 3 : 2) + columns.length">
              <div class="per-form">
                <label>Charged per <select v-saved-value="perUnit(r.entry).unit" @change="setPer(r.row, (per) => (per.unit = ($event.target as HTMLSelectElement).value as Unit))"><option v-for="u in UNIT_IDS" :key="u" :value="u">{{ UNITS[u].label }}</option></select></label>
                <label>Planned cost of one (RM) <input type="number" min="0" step="0.0001" v-saved-value="r.entry.per?.plan" @change="setPerPrice(r.row, 'plan', $event)" /></label>
                <label>Selling price of one <input type="number" min="0" step="0.0001" v-saved-value="r.entry.per?.sell" @change="setPerPrice(r.row, 'sell', $event)" /></label>
                <label v-if="usd">Sold in <select v-saved-value="r.entry.per?.usd ? 'USD' : 'RM'" @change="setPer(r.row, (per) => (per.usd = ($event.target as HTMLSelectElement).value === 'USD'))"><option>RM</option><option>USD</option></select></label>
                <p v-if="quantity(perUnit(r.entry).unit) === undefined" class="loss">This job has no number for that yet. <RouterLink :to="{ query: { tab: ['container', 'c20', 'c40'].includes(perUnit(r.entry).unit) ? 'documents' : 'cargo' } }">Enter it</RouterLink></p>
                <p v-else class="muted">× {{ quantity(perUnit(r.entry).unit)!.toLocaleString('en-MY', { maximumFractionDigits: 3 }) }} on this job. The amounts follow when that changes, until the job is completed.</p>
                <button v-if="r.entry.per" type="button" class="btn small" @click="endPer(r.row)">Type the amounts instead</button>
              </div></td></tr>
          </template>
        </tbody>
      </table>
    </div>
  </section>

  <section>
    <h2><Signature />Sign-off</h2>
    <div class="form">
      <label>Billed by <input v-saved-value="job.fields.billedBy" maxlength="80" @change="setName('billedBy', $event)" /></label>
      <label>Checked by <input v-saved-value="job.fields.checkedBy" maxlength="80" @change="setName('checkedBy', $event)" /></label>
    </div>
  </section>
</template>
