<script setup lang="ts">
import { Trash2, TriangleAlert } from '@lucide/vue'
import { ref, watch } from 'vue'
import { question } from '../lib/confirm'

const dialog = ref<HTMLDialogElement>()
watch(question, (q) => (q ? dialog.value?.showModal() : dialog.value?.close()), { flush: 'post' })
</script>

<template>
  <dialog ref="dialog" class="dialog" aria-labelledby="dialog-title" @cancel.prevent="question?.answer(false)" @click.self="question?.answer(false)">
    <div v-if="question" class="dialog-in">
      <span class="tile late"><TriangleAlert /></span>
      <h2 id="dialog-title">{{ question.title }}</h2>
      <p class="muted">{{ question.text }}</p>
      <div class="row">
        <button type="button" class="btn" autofocus @click="question.answer(false)">Cancel</button>
        <button type="button" class="btn danger solid" @click="question.answer(true)"><Trash2 />{{ question.action }}</button>
      </div>
    </div>
  </dialog>
</template>
