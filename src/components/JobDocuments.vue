<script setup lang="ts">
import { CloudUpload, Container as ContainerIcon, FileCheck2, FileText, FolderOpen, ListChecks, Plus, Trash2 } from '@lucide/vue'
import { computed } from 'vue'
import FileList from './FileList.vue'
import { docKey, formatDate, toDateString, type Container, type Job } from '../lib/job'
import { JOB_TYPES } from '../lib/jobTypes'
import { vSavedValue } from '../lib/savedValue'
import { SHIPPING_DOCS } from '../lib/shippingDocs'

const props = defineProps<{ job: Job; save: (change: (job: Job) => void) => void }>()
/** Read from a PDF before the app kept them. */
const withoutFile = computed(() => (props.job.received ?? []).filter((d) => !props.job.files?.some((f) => f.kind === d.type && f.refNo === d.refNo)))
const def = computed(() => JOB_TYPES[props.job.type])

function toggle(key: string) {
  const done = !props.job.docs[key]
  props.save((job) => {
    if (done) job.docs[key] ??= toDateString(new Date())
    else delete job.docs[key]
  })
}
/** Finds the row again when the change is made. Someone else may have added or removed containers since. */
function changeContainer(i: number, change: (containers: Container[], at: number) => void) {
  const { no } = props.job.containers[i]!
  props.save((job) => {
    const at = job.containers[i]?.no === no ? i : job.containers.findIndex((c) => c.no === no)
    if (at < 0) throw new Error('Someone else changed this container.')
    change(job.containers, at)
  })
}
function setContainer(i: number, key: keyof Container, e: Event) {
  const value = (e.target as HTMLInputElement).value.trim()
  changeContainer(i, (containers, at) => (containers[at]![key] = value))
}
const addContainer = () => props.save((job) => job.containers.push({ no: '', seal: '', delivery: '', advise: '', place: '' }))
const removeContainer = (i: number) => changeContainer(i, (containers, at) => containers.splice(at, 1))
</script>

<template>
  <section>
    <div class="head">
      <h2><FolderOpen />PDF files</h2>
      <RouterLink :to="`/upload?job=${job.id}`" class="btn"><CloudUpload />Add PDFs</RouterLink>
    </div>
    <FileList v-if="job.files?.length" :entries="job.files.map((file) => ({ job, file }))" />
    <p v-else class="muted">None yet. PDFs you upload for this job are kept here.</p>
  </section>
  <section v-if="withoutFile.length">
    <h2><FileCheck2 />Read, but no PDF kept</h2>
    <p class="muted">Upload these again to keep the PDFs.</p>
    <ul class="invoices">
      <li v-for="d in withoutFile" :key="d.type + d.refNo">
        <span class="tile"><FileText /></span>
        <span class="fill"><strong>{{ SHIPPING_DOCS[d.type] }}</strong> · {{ d.refNo }}<small>{{ d.fileName }} · added {{ formatDate(d.date) }}</small></span>
      </li>
    </ul>
  </section>
  <section v-if="def.checklist.length">
    <h2><ListChecks />Document checklist</h2>
    <div class="scroll">
      <table class="list checks">
        <thead v-if="def.parties.length > 1"><tr><th>Document</th><th v-for="p in def.parties" :key="p">{{ p }}</th></tr></thead>
        <tbody>
          <tr v-for="doc in def.checklist" :key="doc">
            <td>{{ doc }}</td>
            <td v-for="p in def.parties" :key="p">
              <label class="check"><input type="checkbox" :checked="!!job.docs[docKey(doc, p)]" :aria-label="docKey(doc, p)" @change="toggle(docKey(doc, p))" />
                <span>{{ job.docs[docKey(doc, p)] ? formatDate(job.docs[docKey(doc, p)]) : 'Not yet' }}</span></label>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
  <section v-if="def.containerPlace">
    <h2><ContainerIcon />Containers</h2>
    <div v-if="job.containers.length" class="scroll">
      <table class="costing">
        <thead><tr><th>Container no</th><th>Seal no</th><th>Delivery</th><th>C/advise</th><th>{{ def.containerPlace }}</th><th></th></tr></thead>
        <tbody>
          <tr v-for="(c, i) in job.containers" :key="i">
            <td v-for="key in (['no', 'seal', 'delivery', 'advise', 'place'] as const)" :key="key">
              <input v-saved-value="c[key]" :aria-label="`Container ${i + 1} ${key}`" @change="setContainer(i, key, $event)" />
            </td>
            <td><button type="button" class="icon-btn danger" title="Remove" :aria-label="`Remove container ${c.no || i + 1}`" @click="removeContainer(i)"><Trash2 /></button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <button type="button" class="btn add" @click="addContainer"><Plus />Add container</button>
  </section>
</template>
