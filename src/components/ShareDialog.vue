<script setup lang="ts">
import { Check, Copy, ExternalLink, Eye, LoaderCircle, Link2, Link2Off, X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { isShared } from '../config'
import { ask } from '../lib/confirm'
import { FILE_KINDS, files } from '../lib/files'
import { formatDate, type Job } from '../lib/job'
import { canShareFile, FILE_DAYS, fetchTracking, newToken, trackUrl, type SharedFile } from '../lib/tracking'
import { useJobStore } from '../stores/jobs'

/** Makes, changes and stops the link that lets a customer follow a job. */
const props = defineProps<{ job: Job }>()
const open = defineModel<boolean>('open', { required: true })
const store = useJobStore()
const dialog = ref<HTMLDialogElement>()
const chosen = ref<string[]>([])
const busy = ref(false)
const error = ref('')
const copied = ref(false)

const share = computed(() => props.job.share)
const offered = computed(() => (isShared ? (props.job.files ?? []).filter(canShareFile) : []))
const url = computed(() => (share.value ? trackUrl(share.value.token) : ''))
const expired = (f: SharedFile) => Date.parse(f.until) < Date.now()
const changed = computed(() => !!share.value && [...chosen.value].sort().join() !== share.value.files.map((f) => f.id).sort().join())
const old = computed(() => share.value?.files.some(expired))
const label = (id: string) => {
  const f = props.job.files!.find((x) => x.id === id)!
  return `${FILE_KINDS[f.kind].label} ${f.refNo}`.trim()
}
watch(open, (is) => {
  if (!is) return dialog.value?.close()
  chosen.value = share.value?.files.map((f) => f.id).filter((id) => offered.value.some((f) => f.id === id)) ?? []
  error.value = ''
  copied.value = false
  dialog.value?.showModal()
}, { flush: 'post' })

async function save() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (!share.value) await fetchTracking('check') // Says so now if the database isn't ready for links.
    const until = new Date(Date.now() + FILE_DAYS * 86_400_000).toISOString()
    const shared: SharedFile[] = []
    for (const id of chosen.value) shared.push({ id, label: label(id), url: await files.link(id, FILE_DAYS * 86_400), until })
    const token = newToken()
    const since = new Date().toISOString()
    await store.update(props.job.id, (j) => { j.share = { token: j.share?.token ?? token, since: j.share?.since ?? since, files: shared } })
  } catch (e) {
    error.value = `Not saved. ${(e as Error).message}`
  } finally {
    busy.value = false
  }
}
async function stop() {
  open.value = false
  if (!(await ask('Stop sharing this job?', `The link stops working for everyone who has it, and a new link will be different. Documents someone already opened can still be opened from their own address for up to ${FILE_DAYS} days.`, 'Stop sharing'))) return
  await store.update(props.job.id, (j) => { delete j.share }).catch((e) => (store.problem = `The link was not stopped. ${(e as Error).message}`))
}
async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2500)
  } catch {
    error.value = "This browser didn't allow copying. Select the link and copy it yourself."
  }
}
</script>

<template>
  <dialog ref="dialog" class="dialog share" aria-labelledby="share-title" @cancel.prevent="open = false" @click.self="open = false">
    <div v-if="open" class="dialog-in">
      <div class="make-head"><h2 id="share-title"><Link2 />Tracking link for the customer</h2><button type="button" class="icon-btn" aria-label="Close" title="Close" @click="open = false"><X /></button></div>
      <p class="muted">Anyone with the link can see this job's route, dates, containers and progress, without a login. Prices, costs, customer names and remarks are never shown.</p>
      <template v-if="share">
        <div class="share-link"><input :value="url" readonly aria-label="Tracking link" @focus="($event.target as HTMLInputElement).select()" /><button type="button" class="btn primary" @click="copy"><component :is="copied ? Check : Copy" />{{ copied ? 'Copied' : 'Copy' }}</button></div>
        <p class="share-since"><a :href="url" target="_blank" rel="noopener"><Eye />See what they see<ExternalLink /></a> · shared since {{ formatDate(share.since.slice(0, 10)) }}</p>
      </template>
      <p v-if="!isShared" class="notice warn">Without the shared database, this link only works in this browser.</p>
      <fieldset v-if="offered.length" class="share-files"><legend>Documents they can open</legend>
        <label v-for="f in offered" :key="f.id" class="check"><input v-model="chosen" type="checkbox" :value="f.id" /> <span>{{ label(f.id) }}<small>{{ f.name }}</small></span></label>
        <p class="muted">Check each one before you share it. Document links work for {{ FILE_DAYS }} days. Supplier invoices can't be shared.</p>
      </fieldset>
      <p v-if="old" class="notice warn">Some document links have run out. Renew them to let the customer open them again.</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="row">
        <button v-if="share" type="button" class="btn danger" @click="stop"><Link2Off />Stop sharing</button>
        <button v-if="!share || changed || old" type="button" class="btn primary" :disabled="busy" @click="save"><component :is="busy ? LoaderCircle : Check" :class="{ spin: busy }" />{{ !share ? 'Make the link' : changed ? 'Save documents' : 'Renew documents' }}</button>
      </div>
    </div>
  </dialog>
</template>
