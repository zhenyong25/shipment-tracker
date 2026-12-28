<script setup lang="ts">
import { Plus, Trash2 } from '@lucide/vue'
import { UNIT_IDS, UNITS } from '../lib/cargo'
import { CHARGES } from '../lib/charges'
import type { JobType } from '../lib/jobTypes'
import { money } from '../lib/job'
import { chargeName, lineTotal, newLine, quoteQuantity, type PriceLine, type Quote } from '../lib/quotes'

/** The charges of a quotation, or of a carrier rate, which has no selling prices. */
const props = defineProps<{ type: JobType; quote?: Quote }>()
const lines = defineModel<PriceLine[]>({ required: true })
const sections = (type: JobType) => [...new Set(CHARGES[type].map((c) => c.section))]
const amount = (e: Event) => { const { value } = e.target as HTMLInputElement; return value === '' || !(Number(value) >= 0) ? undefined : Number(value) }
const total = (l: PriceLine) => (props.quote ? lineTotal(props.quote, l, 'sell') : undefined)
const how = (n?: number) => (n === undefined ? 'Number not known' : `× ${n.toLocaleString('en-MY', { maximumFractionDigits: 3 })}`)
</script>

<template>
  <div v-if="lines.length" class="scroll">
    <table class="costing price-lines">
      <thead><tr><th>Charge</th><th>Per</th><th>Currency</th><th class="num">Cost of one</th><th v-if="quote" class="num">Price of one</th><th v-if="quote" class="num">Price (RM)</th><th></th></tr></thead>
      <tbody>
        <tr v-for="(l, i) in lines" :key="l.id">
          <td><select v-model="l.chargeId" :aria-label="`Line ${i + 1} charge`"><optgroup v-for="s in sections(type)" :key="s" :label="s"><option v-for="c in CHARGES[type].filter((x) => x.section === s)" :key="c.id" :value="c.id">{{ c.label }}</option></optgroup></select>
            <input v-model="l.text" maxlength="120" :placeholder="`Shown as “${chargeName(type, { ...l, text: '' })}”`" :aria-label="`Line ${i + 1} other name`" /></td>
          <td><select v-model="l.unit" :aria-label="`Line ${i + 1} per`"><option v-for="u in UNIT_IDS" :key="u" :value="u">{{ UNITS[u].label }}</option></select>
            <small v-if="quote" :class="{ loss: quoteQuantity(quote, l.unit) === undefined }">{{ how(quoteQuantity(quote, l.unit)) }}</small></td>
          <td><select v-model="l.currency" :aria-label="`Line ${i + 1} currency`"><option>RM</option><option>USD</option></select></td>
          <td class="num"><input type="number" min="0" step="0.0001" :value="l.cost" :aria-label="`Line ${i + 1} cost`" @change="l.cost = amount($event)" /></td>
          <td v-if="quote" class="num"><input type="number" min="0" step="0.0001" :value="l.sell" :aria-label="`Line ${i + 1} price`" @change="l.sell = amount($event)" /></td>
          <td v-if="quote" class="num"><strong>{{ total(l) === undefined ? '–' : money(total(l)!) }}</strong></td>
          <td><button type="button" class="icon-btn danger" title="Remove" :aria-label="`Remove line ${i + 1}`" @click="lines = lines.filter((x) => x !== l)"><Trash2 /></button></td>
        </tr>
      </tbody>
    </table>
  </div>
  <button type="button" class="btn add" @click="lines = [...lines, newLine(type)]"><Plus />Add charge</button>
</template>
