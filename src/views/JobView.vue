<script setup lang="ts">
import { ArrowRight, Calculator, Check, CircleCheckBig, ClipboardList, FileClock, FilePen, FolderOpen, Link2, Package, RotateCcw, Stamp, Trash2, TriangleAlert } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import NotFoundView from './NotFoundView.vue'
import CostingSheet from '../components/CostingSheet.vue'
import FieldGroups from '../components/FieldGroups.vue'
import LivePanel from '../components/LivePanel.vue'
import MoneyStrip from '../components/MoneyStrip.vue'
import CargoSheet from '../components/CargoSheet.vue'
import CustomsSheet from '../components/CustomsSheet.vue'
import HistoryList from '../components/HistoryList.vue'
import JobDocuments from '../components/JobDocuments.vue'
import { customer, documentDate, dueLabel, formatDate, nextStep, progressLabel, toDateString, type Job } from '../lib/job'
import { isImport, JOB_TYPES } from '../lib/jobTypes'
import ShareDialog from '../components/ShareDialog.vue'
import PlaceName from '../components/PlaceName.vue'
import FreeBadge from '../components/FreeBadge.vue'
import { permitProblems } from '../lib/customs'
import { urgentContainers } from '../lib/freeTime'
import { OUTGOING, outgoingFor } from '../lib/outgoing'
import { isShared } from '../config'
import { ask } from '../lib/confirm'
import { stepIcon, TYPE_ICONS } from '../lib/icons'
import { hasVoyage, isAir } from '../lib/voyage'
import { useJobStore } from '../stores/jobs'

const props = defineProps<{ id: string }>()
const store = useJobStore()
const route = useRoute()
const router = useRouter()

const job = computed(() => store.byId(props.id))
const sharing = ref(false)
const urgent = computed(() => urgentContainers(job.value!).sort((a, b) => a.left - b.left)[0])
const def = computed(() => JOB_TYPES[job.value!.type])
const tab = computed(() => (['cargo', ...(hasVoyage(job.value!) ? ['customs'] : []), 'documents', 'costing', ...(isShared ? ['history'] : [])].includes(String(route.query.tab)) ? String(route.query.tab) : 'sheet'))

async function save(change: (job: Job) => void) {
  const jobNo = job.value?.jobNo
  try {
    await store.update(props.id, change)
    store.problem = ''
  } catch (e) {
    store.problem = `Your last change to job ${jobNo} was not saved. ${(e as Error).message}`
  }
}
function toggleStep(id: string) {
  const done = !job.value!.steps[id]
  save((j) => {
    if (done) j.steps[id] ??= documentDate(j, id) || toDateString(new Date())
    else delete j.steps[id]
  })
}
const setCompleted = (completed: boolean) => save((j) => (j.completed = completed))
async function remove() {
  if (!(await ask(`Delete job ${job.value!.jobNo}?`, `Its job sheet, PDF list and costing go too. This can't be undone.${isShared ? ' The history keeps who deleted it.' : ''}`, 'Delete job'))) return
  try {
    await store.remove(props.id)
    router.push('/jobs')
  } catch (e) {
    store.problem = `The job was not deleted. ${(e as Error).message}`
  }
}
</script>

<template>
  <NotFoundView v-if="!job" />
  <template v-else>
    <div class="head">
      <div class="job-title">
        <span class="tile big" :class="hasVoyage(job) && (isImport(job.type) ? 'import' : 'export')"><component :is="TYPE_ICONS[job.type]" /></span>
        <div>
        <h1>{{ job.jobNo }}</h1>
        <p class="muted">{{ def.label }} · {{ customer(job) || 'Customer not set' }} · <PlaceName :place="job.fields.pol" :air="isAir(job)" :name="job.fields.pol || '?'" /> <ArrowRight class="arrow" aria-label="to" /> <PlaceName :place="job.fields.pod" :air="isAir(job)" :name="job.fields.pod || '?'" /> · {{ isImport(job.type) ? `ETA ${formatDate(job.fields.etaPod)}` : `ETD ${formatDate(job.fields.etdPol)}` }}</p>
        <p v-if="job.updatedBy" class="muted byline"><template v-if="job.createdBy">Created by {{ job.createdBy }} · </template>Last changed by {{ job.updatedBy }}, {{ formatDate(toDateString(new Date(job.updatedAt))) }}</p>
        <span class="badges">
          <span class="badge" :class="{ done: job.completed }">{{ job.completed || !def.steps.length ? progressLabel(job) : `Next: ${progressLabel(job)}` }}</span>
          <span v-if="dueLabel(job)" class="badge late"><TriangleAlert />{{ dueLabel(job) }}</span>
          <RouterLink v-if="permitProblems(job).length" :to="{ query: { tab: 'customs' } }" class="badge late"><TriangleAlert />Permit missing</RouterLink>
          <FreeBadge v-if="urgent" named :time="urgent" />
        </span>
        </div>
      </div>
      <div class="row">
        <button type="button" class="btn" @click="sharing = true"><Link2 />{{ job.share ? 'Shared with customer' : 'Share with customer' }}</button>
        <button type="button" class="btn" @click="setCompleted(!job.completed)"><component :is="job.completed ? RotateCcw : CircleCheckBig" />{{ job.completed ? 'Reopen job' : 'Mark completed' }}</button>
        <button type="button" class="btn danger" @click="remove"><Trash2 />Delete</button>
      </div>
    </div>

    <ShareDialog v-model:open="sharing" :job="job" />
    <MoneyStrip :job="job" />

    <ol v-if="def.steps.length" class="steps" :style="{ '--count': def.steps.length }">
      <li v-for="s in def.steps" :key="s.id" :class="{ next: s.id === nextStep(job)?.id }">
        <button type="button" :aria-pressed="!!job.steps[s.id]" @click="toggleStep(s.id)">
          <span class="dot"><Check v-if="job.steps[s.id]" /><component :is="stepIcon(s.id)" v-else /></span>
          <strong>{{ s.no }}. {{ s.label }}</strong>
          <small>{{ job.steps[s.id] ? formatDate(job.steps[s.id]) : 'Not done' }}</small>
        </button>
      </li>
    </ol>

    <div class="make-row"><span class="muted">Make a PDF to send:</span><RouterLink v-for="k in outgoingFor(job)" :key="k" :to="`/jobs/${job.id}/make/${k}`" class="btn small"><FilePen />{{ OUTGOING[k].label }}</RouterLink></div>

    <nav class="tabs" aria-label="Job sections">
      <RouterLink :to="{ query: {} }" :aria-current="tab === 'sheet' ? 'page' : undefined"><ClipboardList />Job sheet</RouterLink>
      <RouterLink :to="{ query: { tab: 'cargo' } }" :aria-current="tab === 'cargo' ? 'page' : undefined"><Package />Cargo</RouterLink>
      <RouterLink v-if="hasVoyage(job)" :to="{ query: { tab: 'customs' } }" :aria-current="tab === 'customs' ? 'page' : undefined"><Stamp />Customs</RouterLink>
      <RouterLink :to="{ query: { tab: 'documents' } }" :aria-current="tab === 'documents' ? 'page' : undefined"><FolderOpen />{{ def.containerPlace ? 'Documents and containers' : 'Documents' }}</RouterLink>
      <RouterLink :to="{ query: { tab: 'costing' } }" :aria-current="tab === 'costing' ? 'page' : undefined"><Calculator />Costing</RouterLink>
      <RouterLink v-if="isShared" :to="{ query: { tab: 'history' } }" :aria-current="tab === 'history' ? 'page' : undefined"><FileClock />History</RouterLink>
    </nav>

    <CostingSheet v-if="tab === 'costing'" :job="job" :save="save" />
    <CargoSheet v-else-if="tab === 'cargo'" :job="job" :save="save" />
    <CustomsSheet v-else-if="tab === 'customs'" :job="job" :save="save" />
    <JobDocuments v-else-if="tab === 'documents'" :job="job" :save="save" />
    <HistoryList v-else-if="tab === 'history'" :job-id="job.id" :version="store.pending.length ? undefined : job.updatedAt" />
    <template v-else>
      <p class="muted">Changes save as you leave each box.<template v-if="job.bookingFile"> Filled from {{ job.bookingFile }}.</template></p>
      <LivePanel v-if="isShared && hasVoyage(job)" :job="job" :save="save" />
      <FieldGroups :job="job" :save="save" />
    </template>
  </template>
</template>
