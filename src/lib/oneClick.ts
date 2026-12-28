import { shallowRef } from 'vue'
import type { Job } from './job'
import type { useJobStore } from '../stores/jobs'

type Change = (job: Job) => void
/** Changes made with one click, and a way back from the last one. */
export function useOneClick(store: ReturnType<typeof useJobStore>) {
  const last = shallowRef<{ text: string; undo: () => Promise<void> }>()
  async function apply(ids: string[], change: Change): Promise<string[]> {
    const saved: string[] = []
    try {
      for (const id of ids) {
        await store.update(id, change)
        saved.push(id)
      }
      store.problem = ''
    } catch (e) {
      store.problem = `${saved.length ? `Only ${saved.length} of ${ids.length} saved.` : 'Not saved.'} ${(e as Error).message}`
    }
    return saved
  }
  async function run(ids: string[], action: { done: string; change: Change; undo: Change }) {
    last.value = undefined
    const saved = await apply(ids, action.change)
    if (saved.length === ids.length) last.value = { text: action.done, undo: async () => { last.value = undefined; await apply(saved, action.undo) } }
    return saved
  }
  return { last, run }
}
