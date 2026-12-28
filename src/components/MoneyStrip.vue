<script setup lang="ts">
import { Coins, Package, Percent, TrendingDown, TrendingUp, TriangleAlert, Wallet } from '@lucide/vue'
import { computed } from 'vue'
import { money, overPlan, sum, type Job } from '../lib/job'
import { isImport } from '../lib/jobTypes'
import { moneyOf, percent } from '../lib/money'

/** What a job earns, on every tab of it. */
const props = defineProps<{ job: Job }>()
const m = computed(() => moneyOf(props.job))
const loss = computed(() => (m.value.profit ?? 0) < 0)
const over = computed(() => overPlan(props.job))
const cargo = computed(() => props.job.fields.invoiceValue ?? '')
/** The cargo value in MYR, when it is in USD and the job has a rate. */
const cargoMyr = computed(() => {
  const n = Number(cargo.value.match(/^USD ([\d,]+(\.\d+)?)$/)?.[1]?.replace(/,/g, ''))
  return n && props.job.fxRate ? n * props.job.fxRate : null
})
const costing = { query: { tab: 'costing' } }
</script>

<template>
  <section class="money-strip" :class="{ gain: m.profit !== null && !loss, loss }" aria-label="Money">
    <dl>
      <div><dt><Coins />Selling</dt><dd v-if="m.selling === null"><RouterLink :to="costing">Enter the USD rate</RouterLink></dd><dd v-else-if="!m.selling"><RouterLink :to="costing">Enter prices</RouterLink></dd><dd v-else>RM {{ money(m.selling) }}</dd></div>
      <div><dt><Wallet />Cost</dt><dd>{{ m.cost === null ? 'Not known' : `RM ${money(m.cost)}` }}<small v-if="m.estimated">RM {{ money(m.estimated) }} is still planned</small></dd></div>
      <div class="result"><dt><component :is="loss ? TrendingDown : TrendingUp" />{{ loss ? 'Loss' : 'Profit' }}</dt><dd>{{ m.profit === null ? 'Not known yet' : `RM ${money(m.profit)}` }}</dd></div>
      <div class="result"><dt><Percent />Margin</dt><dd>{{ m.margin === null ? 'Not known yet' : percent(m.margin) }}</dd></div>
      <div v-if="cargo || isImport(job.type)"><dt><Package />Cargo value</dt><dd>{{ cargo || 'Not set' }}<small v-if="cargoMyr">About RM {{ money(cargoMyr) }}</small><small v-else-if="!cargo">Comes from the commercial invoice</small></dd></div>
    </dl>
    <p v-if="over.length" class="over-plan"><TriangleAlert /><span><strong>Supplier invoices are RM {{ money(sum(over.map((o) => o.over))) }} over plan.</strong> <template v-for="(o, i) in over" :key="o.chargeId">{{ i ? ', ' : '' }}{{ o.label }} +{{ money(o.over) }}</template></span></p>
  </section>
</template>
