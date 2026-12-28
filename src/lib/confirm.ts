import { shallowRef } from 'vue'

export interface Question { title: string; text: string; action: string; answer: (yes: boolean) => void }
export const question = shallowRef<Question>()

/** Asks before something that can't be undone. ConfirmDialog shows the question. */
export function ask(title: string, text: string, action: string): Promise<boolean> {
  question.value?.answer(false)
  return new Promise((resolve) => {
    question.value = { title, text, action, answer: (yes) => { question.value = undefined; resolve(yes) } }
  })
}
