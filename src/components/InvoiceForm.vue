<script setup lang="ts">
import { Plus, Save, X } from '@lucide/vue'
import { computed, reactive, ref } from 'vue'
import { CHARGES } from '../lib/charges'
import { suggestCharge } from '../lib/documents'
import { money, round2, sum, type Job } from '../lib/job'
import { INVOICE_KINDS, INVOICE_STEPS, JOB_TYPES, type InvoiceKind } from '../lib/jobTypes'
import { applyInvoice, useJobStore } from '../stores/jobs'

const props = defineProps<{ job: Job }>()
const emit = defineEmits<{ close: [] }>()
const store = useJobStore()

interface Line { name: string; chargeId: string; amount: number | ''; tax: number | '' }
const blank = (): Line => ({ name: '', chargeId: '', amount: '', tax: '' })
const lineTotal = (l: Line) => round2((l.amount || 0) + (l.tax || 0))

const kinds = Object.keys(INVOICE_KINDS) as InvoiceKind[]
/** Starts with the kind this job is still waiting for. */
const expected = kinds.find((k) => JOB_TYPES[props.job.type].steps.some((s) => s.id.endsWith('_invoice') && !props.job.steps[s.id] && INVOICE_STEPS[k].includes(s.id)))
const form = reactive({ kind: expected ?? 'haulier', supplier: '', invoiceNo: '', date: '' })
const lines = ref<Line[]>([blank()])
const total = computed(() => sum(lines.value.map(lineTotal)))
const error = ref('')
const saving = ref(false)

function suggest(line: Line) {
  if (line.chargeId) return
  const s = suggestCharge(props.job.type, line.name, form.kind)
  if (s.sure) line.chargeId = s.chargeId
}

async function save() {
  if (saving.value) return
  saving.value = true
  const invoiceNo = form.invoiceNo.trim()
  try {
    store.assertNewInvoice(invoiceNo)
    const invoice = {
      kind: form.kind, supplier: form.supplier.trim(), invoiceNo, date: form.date, fileName: '',
      lines: lines.value.map((l) => ({ name: l.name.trim(), currency: 'MYR', rate: 1, foreign: null, myr: lineTotal(l), chargeId: l.chargeId })),
    }
    await store.update(props.job.id, (job) => applyInvoice(job, invoice))
    emit('close')
  } catch (e) {
    error.value = `Not saved. ${(e as Error).message}`
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="panel" @submit.prevent="save">
    <div class="form">
      <label>From <select v-model="form.kind"><option v-for="k in kinds" :key="k" :value="k">{{ INVOICE_KINDS[k] }}</option></select></label>
      <label>Supplier <input v-model="form.supplier" required maxlength="120" /></label>
      <label>Invoice number <input v-model="form.invoiceNo" required maxlength="60" pattern=".*\S.*" /></label>
      <label>Invoice date <input v-model="form.date" type="date" required /></label>
    </div>
    <div class="scroll">
      <table class="costing">
        <thead><tr><th>Charge on the invoice</th><th>Goes to costing line</th><th class="num">RM before tax</th><th class="num">SST</th><th class="num">Total</th><th></th></tr></thead>
        <tbody>
          <tr v-for="(l, i) in lines" :key="i">
            <td><input v-model="l.name" required maxlength="120" :aria-label="`Charge ${i + 1}`" @change="suggest(l)" /></td>
            <td><select v-model="l.chargeId" required :aria-label="`Costing line ${i + 1}`">
              <option value="" disabled>Choose a line</option>
              <option v-for="c in CHARGES[job.type]" :key="c.id" :value="c.id">{{ c.code }} {{ c.label }}</option>
            </select></td>
            <td class="num"><input v-model.number="l.amount" type="number" step="0.01" required :aria-label="`Amount ${i + 1}`" /></td>
            <td class="num"><input v-model.number="l.tax" type="number" step="0.01" :aria-label="`SST ${i + 1}`" /></td>
            <td class="num">{{ money(lineTotal(l)) }}</td>
            <td><button v-if="lines.length > 1" type="button" class="icon-btn" title="Remove" :aria-label="`Remove charge ${i + 1}`" @click="lines.splice(i, 1)"><X /></button></td>
          </tr>
        </tbody>
        <tfoot><tr><th colspan="4">Total, check it against the invoice</th><th class="num">{{ money(total) }}</th><th></th></tr></tfoot>
      </table>
    </div>
    <p v-if="error" class="error after" role="alert">{{ error }}</p>
    <div class="row after">
      <button class="btn primary" :disabled="saving"><Save />{{ saving ? 'Saving…' : 'Save invoice' }}</button>
      <button type="button" class="btn" @click="lines.push(blank())"><Plus />Add charge</button>
      <button type="button" class="btn" @click="emit('close')">Cancel</button>
    </div>
  </form>
</template>
