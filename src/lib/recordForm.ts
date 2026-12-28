import { computed, reactive, ref } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { ask } from './confirm'
import type { RecordKind, Records } from './records'
import { useRecordStore } from '../stores/records'

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x))
/** A form for one quotation or rate, which is only saved when someone says so. */
export function useRecordForm<K extends RecordKind>(kind: K, id: string, fresh: () => Records[K]) {
  const store = useRecordStore()
  const start = store.row(kind, id)
  const form = reactive(copy(start?.data ?? fresh())) as Records[K]
  const version = ref(start?.version)
  const saved = ref(JSON.stringify(form))
  const changed = computed(() => JSON.stringify(form) !== saved.value)
  const busy = ref(false)
  const error = ref('')
  async function save(): Promise<boolean> {
    if (busy.value) return false
    busy.value = true
    error.value = ''
    const sent = JSON.stringify(form)
    try {
      version.value = (await store.save(kind, JSON.parse(sent), version.value)).version
      saved.value = sent
      return true
    } catch (e) {
      error.value = `Not saved. ${(e as Error).message}`
      return false
    } finally {
      busy.value = false
    }
  }
  const mayLeave = () => !changed.value || ask('Leave without saving?', 'What you changed here will be lost.', 'Leave')
  onBeforeRouteLeave(mayLeave)
  onBeforeRouteUpdate(mayLeave)
  /** After deleting it there is nothing left to save. */
  const forget = () => { saved.value = JSON.stringify(form) }
  return { form, version, changed, busy, error, save, forget }
}
