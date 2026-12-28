import { defineStore } from 'pinia'
import { ref } from 'vue'
import { isShared } from '../config'
import { localRecords, NotSetUp, recordDatabase, type RecordDatabase, type RecordKind, type RecordRow, type Records } from '../lib/records'

/** Quotations, carrier rates and customers. */
export function setupRecords(database: RecordDatabase) {
  const rows = ref<RecordRow[]>([])
  const loaded = ref(false)
  const notSetUp = ref(false)
  const error = ref('')
  let session = 0

  async function refresh() {
    const mine = session
    try {
      const all = await database.all()
      if (mine !== session) return
      rows.value = all
      loaded.value = true
      notSetUp.value = false
      error.value = ''
    } catch (e) {
      if (mine !== session) return
      notSetUp.value = e instanceof NotSetUp
      error.value = (e as Error).message
    }
  }
  function clear() {
    session++
    rows.value = []
    loaded.value = notSetUp.value = false
    error.value = ''
  }
  const list = <K extends RecordKind>(kind: K) => rows.value.filter((r) => r.kind === kind).map((r) => r.data as Records[K])
  const row = <K extends RecordKind>(kind: K, id: string) => rows.value.find((r) => r.kind === kind && r.id === id) as RecordRow<K> | undefined

  const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x))
  /** Saves a new one, or a change to `version`. */
  async function save<K extends RecordKind>(kind: K, data: Records[K], version?: number): Promise<RecordRow<K>> {
    const mine = session
    const saved = version === undefined ? await database.insert(kind, copy(data)) : await database.save(copy(data), version)
    if (!saved) {
      await refresh()
      throw new Error(row(kind, data.id) ? 'Someone else changed this while you were working on it. Open it again to see their version.' : 'Someone else deleted this.')
    }
    if (mine === session) rows.value = [...rows.value.filter((r) => r.id !== saved.id), saved]
    return saved as RecordRow<K>
  }
  async function remove(id: string) {
    await database.remove(id)
    rows.value = rows.value.filter((r) => r.id !== id)
  }
  return { rows, loaded, notSetUp, error, refresh, clear, list, row, save, remove }
}
export const useRecordStore = defineStore('records', () => setupRecords(isShared ? recordDatabase : localRecords))
