<script setup lang="ts">
import { Box, Container as ContainerIcon, Package, Plus, Ruler, Scale, Trash2, Weight } from '@lucide/vue'
import { computed } from 'vue'
import { cargoToSheet, cargoTotals, containerCounts, lineCbm, PACKINGS, type CargoLine } from '../lib/cargo'
import type { Job } from '../lib/job'
import { JOB_TYPES } from '../lib/jobTypes'
import { vSavedValue } from '../lib/savedValue'
import { isAir } from '../lib/voyage'

const props = defineProps<{ job: Job; save: (change: (job: Job) => void) => void }>()
const lines = computed(() => props.job.cargo ?? [])
const totals = computed(() => cargoTotals(props.job))
const containers = computed(() => containerCounts(props.job))
const show = (n: number | undefined, unit: string) => (n === undefined ? 'Not known' : `${n.toLocaleString('en-MY', { maximumFractionDigits: 3 })} ${unit}`)
const air = computed(() => isAir(props.job))
const byVolume = computed(() => (totals.value.volumeWeight ?? 0) > (totals.value.weight ?? 0))

type Text = 'description' | 'packing'
type Size = 'packages' | 'length' | 'width' | 'height' | 'weight' | 'cbm'
const SIZES: { key: Size; label: string; step: string }[] = [
  { key: 'length', label: 'L (cm)', step: '0.1' }, { key: 'width', label: 'W (cm)', step: '0.1' }, { key: 'height', label: 'H (cm)', step: '0.1' }, { key: 'weight', label: 'Total kg', step: '0.01' },
]
function change(id: string, edit: (line: CargoLine) => void) {
  props.save((job) => {
    const line = job.cargo?.find((l) => l.id === id)
    if (!line) throw new Error('Someone else removed this row.')
    edit(line)
    cargoToSheet(job)
  })
}
function setText(id: string, key: Text, e: Event) {
  const value = (e.target as HTMLInputElement).value.trim()
  change(id, (l) => { if (value) l[key] = value; else delete l[key] })
}
function setSize(id: string, key: Size, e: Event) {
  const { value } = e.target as HTMLInputElement
  change(id, (l) => { if (value === '' || !(Number(value) >= 0)) delete l[key]; else l[key] = Number(value) })
}
function add() {
  const id = crypto.randomUUID()
  props.save((job) => {
    job.cargo ??= []
    if (!job.cargo.some((l) => l.id === id)) job.cargo.push({ id })
  })
}
const remove = (id: string) => props.save((job) => {
  job.cargo = (job.cargo ?? []).filter((l) => l.id !== id)
  if (!job.cargo.length) delete job.cargo
  cargoToSheet(job)
})
</script>

<template>
  <dl class="tiles cargo-tiles">
    <div><dt><Package />Packages</dt><dd>{{ show(totals.packages, '') }}</dd></div>
    <div><dt><Weight />Gross weight</dt><dd>{{ show(totals.weight, 'kg') }}</dd></div>
    <div><dt><Box />Volume</dt><dd>{{ show(totals.cbm, 'CBM') }}</dd></div>
    <div v-if="air"><dt><Scale />Chargeable weight</dt><dd>{{ show(totals.chargeable, 'kg') }}</dd><dd v-if="totals.chargeable" class="then">{{ byVolume ? 'By volume' : 'By gross weight' }}. Volume weight {{ show(totals.volumeWeight, 'kg') }}, at 6,000 cm³ to 1 kg</dd></div>
    <div v-else><dt><Scale />Revenue tons (W/M)</dt><dd>{{ show(totals.revenueTons, 'W/M') }}</dd><dd v-if="totals.revenueTons" class="then">For LCL: tonnes or CBM, whichever is more</dd></div>
  </dl>
  <section>
    <h2><Ruler />Cargo</h2>
    <p class="muted">With the size of one package, the volume works itself out. The totals go to the job sheet and to prices per unit on the costing sheet.</p>
    <div v-if="lines.length" class="scroll">
      <table class="costing cargo-table">
        <thead><tr><th>Description</th><th class="num">Packages</th><th>Kind</th><th v-for="s in SIZES" :key="s.key" class="num">{{ s.label }}</th><th class="num">CBM</th><th></th></tr></thead>
        <tbody>
          <tr v-for="(l, i) in lines" :key="l.id">
            <td><input v-saved-value="l.description" :aria-label="`Row ${i + 1} description`" maxlength="200" @change="setText(l.id, 'description', $event)" /></td>
            <td class="num"><input type="number" min="0" step="1" v-saved-value="l.packages" :aria-label="`Row ${i + 1} packages`" @change="setSize(l.id, 'packages', $event)" /></td>
            <td><select v-saved-value="l.packing" :aria-label="`Row ${i + 1} kind of package`" @change="setText(l.id, 'packing', $event)"><option value="">Not set</option><option v-for="p in PACKINGS" :key="p">{{ p }}</option></select></td>
            <td v-for="s in SIZES" :key="s.key" class="num"><input type="number" min="0" :step="s.step" v-saved-value="l[s.key]" :aria-label="`Row ${i + 1} ${s.label}`" @change="setSize(l.id, s.key, $event)" /></td>
            <td class="num"><strong v-if="lineCbm(l) !== undefined && lineCbm({ ...l, cbm: undefined }) !== undefined">{{ lineCbm(l) }}</strong><input v-else type="number" min="0" step="0.001" v-saved-value="l.cbm" :aria-label="`Row ${i + 1} CBM`" @change="setSize(l.id, 'cbm', $event)" /></td>
            <td><button type="button" class="icon-btn danger" title="Remove" :aria-label="`Remove row ${i + 1}`" @click="remove(l.id)"><Trash2 /></button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <button type="button" class="btn add" @click="add"><Plus />Add cargo</button>
  </section>
  <section v-if="JOB_TYPES[job.type].containerPlace">
    <h2><ContainerIcon />Containers</h2>
    <p class="muted">{{ containers.all ? `${containers.all} ${containers.all === 1 ? 'container' : 'containers'}${containers.c20 === undefined ? ', sizes not set' : `: ${containers.c20} × 20', ${containers.c40} × 40' or 45'`}.` : 'None yet.' }} <RouterLink :to="{ query: { tab: 'documents' } }">Container numbers and sizes</RouterLink></p>
  </section>
</template>
