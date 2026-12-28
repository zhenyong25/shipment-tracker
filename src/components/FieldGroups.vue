<script setup lang="ts">
import { groupIcon } from '../lib/icons'
import type { Job } from '../lib/job'
import { JOB_TYPES } from '../lib/jobTypes'
import { vSavedValue } from '../lib/savedValue'

const props = defineProps<{ job: Job; save: (change: (job: Job) => void) => void }>()

function set(id: string, e: Event) {
  const value = (e.target as HTMLInputElement).value.trim()
  props.save((job) => {
    if (value) job.fields[id] = value
    else delete job.fields[id]
  })
}
</script>

<template>
  <section v-for="g in JOB_TYPES[job.type].groups" :key="g.title" class="panel">
    <h2><component :is="groupIcon(g.title)" />{{ g.title }}</h2>
    <div class="form">
      <label v-for="x in g.fields" :key="x.id" :class="{ wide: x.type === 'textarea' }">{{ x.label }}
        <textarea v-if="x.type === 'textarea'" rows="4" v-saved-value="job.fields[x.id]" @change="set(x.id, $event)" />
        <select v-else-if="x.type === 'select'" v-saved-value="job.fields[x.id]" @change="set(x.id, $event)">
          <option value="">Not set</option>
          <option v-for="o in x.options" :key="o">{{ o }}</option>
        </select>
        <input v-else :type="x.type ?? 'text'" v-saved-value="job.fields[x.id]" @change="set(x.id, $event)" />
      </label>
    </div>
  </section>
</template>
