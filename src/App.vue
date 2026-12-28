<script setup lang="ts">
import SharedGate from './components/SharedGate.vue'
import { isShared } from './config'
import { useJobStore } from './stores/jobs'

const store = useJobStore()
</script>

<template>
  <header class="topbar">
    <div class="wrap topbar-in">
      <RouterLink to="/" class="brand">Shipment Tracker</RouterLink>
      <template v-if="!isShared || store.loaded">
        <nav aria-label="Main">
          <RouterLink to="/">Dashboard</RouterLink>
          <RouterLink to="/jobs">Jobs</RouterLink>
          <RouterLink to="/jobs/new">New job</RouterLink>
          <RouterLink v-if="isShared" to="/account">Account</RouterLink>
        </nav>
        <span v-if="store.pending.length" class="muted" role="status">Saving…</span>
        <RouterLink to="/upload" class="btn primary">Upload document</RouterLink>
      </template>
    </div>
  </header>
  <main class="wrap">
    <component :is="isShared ? SharedGate : 'div'">
      <!-- The key resets a page's form when only the id in the address changes. -->
      <RouterView v-slot="{ Component, route }">
        <component :is="Component" :key="route.path" />
      </RouterView>
    </component>
  </main>
  <div v-if="store.problem" class="toast" role="alert"><span>{{ store.problem }}</span><button type="button" class="btn" @click="store.problem = ''">Close</button></div>
</template>
