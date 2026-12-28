import type { ObjectDirective } from 'vue'

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
const shown = new WeakMap<Field, string>()

function set(el: Field, value: unknown) {
  const text = value == null ? '' : String(value)
  if (el.value !== text) el.value = text
  shown.set(el, el.value)
}

/**
 * Shows a saved value in a box, like `:value`, but never replaces what someone is still typing.
 * Saves and other people's changes can arrive at any moment.
 */
export const vSavedValue: ObjectDirective<Field, unknown> = {
  mounted(el, { value }) {
    set(el, value)
    el.addEventListener('change', () => shown.set(el, el.value))
  },
  updated(el, { value }) {
    const typing = document.activeElement === el && el.value !== shown.get(el)
    if (!typing) set(el, value)
  },
}
