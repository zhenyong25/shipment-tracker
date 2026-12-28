<script setup lang="ts">
import { CircleDollarSign, CloudUpload, FileSpreadsheet, FolderOpen, Globe2, LayoutList, ListTodo, LoaderCircle, Search, TriangleAlert, X } from '@lucide/vue'
import { computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import BrandMark from './components/BrandMark.vue'
import FileViewer from './components/FileViewer.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import QuickSearch from './components/QuickSearch.vue'
import DropAnywhere from './components/DropAnywhere.vue'
import SharedGate from './components/SharedGate.vue'
import { isShared } from './config'
import { initials } from './lib/initials'
import { searching } from './lib/search'
import { fixOldDates } from './lib/oldDates'
import { useJobStore } from './stores/jobs'
import { useSessionStore } from './stores/session'

const store = useJobStore()
const route = useRoute()
const session = isShared ? useSessionStore() : undefined
const inside = computed(() => !session || (!!session.userId && store.loaded))
watch(inside, (is) => { if (is) fixOldDates(store) }, { immediate: true })
/** Pages that anyone may see, without a login. The address is used until the router knows the page. */
const openPage = computed(() => (route.matched.length ? !!route.meta.open : location.pathname.startsWith('/track/')))
const signedOut = computed(() => !!session && session.ready && !session.userId)
/** Pages where the globe fills the screen, with everything else on top of it. */
const immersive = computed(() => signedOut.value || (inside.value && !!route.meta.immersive))
</script>

<template>
  <main v-if="openPage" class="wrap"><RouterView v-slot="{ Component, route: shown }"><component :is="Component" :key="shown.path" /></RouterView></main>
  <template v-else>
  <header v-if="!signedOut" class="topbar" :class="{ over: immersive }">
    <div class="topbar-in" :class="{ wrap: !immersive }">
      <RouterLink to="/" class="brand-link"><BrandMark /></RouterLink>
      <template v-if="inside">
        <nav aria-label="Main">
          <RouterLink to="/"><Globe2 />Globe</RouterLink>
          <RouterLink to="/today"><ListTodo />Today</RouterLink>
          <RouterLink to="/jobs"><LayoutList />Jobs</RouterLink>
          <RouterLink to="/quotes"><FileSpreadsheet />Quotes</RouterLink>
          <RouterLink to="/documents"><FolderOpen />Documents</RouterLink>
          <RouterLink to="/money"><CircleDollarSign />Money</RouterLink>
        </nav>
        <span v-if="store.pending.length" class="saving" role="status"><LoaderCircle class="spin" />Saving…</span>
        <button type="button" class="btn find" aria-label="Find a job" title="Find a job (Ctrl K)" @click="searching = true"><Search /><span class="find-text">Find a job</span><kbd>/</kbd></button>
        <RouterLink to="/upload" aria-label="Upload document" class="btn primary"><CloudUpload /><span>Upload<span class="long"> document</span></span></RouterLink>
        <RouterLink v-if="session" to="/account" class="avatar" title="Account" aria-label="Account">{{ initials(session.name || session.email) }}</RouterLink>
      </template>
    </div>
  </header>
  <main :class="immersive ? 'immersive' : 'wrap'">
    <component :is="isShared ? SharedGate : 'div'">
      <!-- The key resets a page's form when only the id in the address changes. -->
      <RouterView v-slot="{ Component, route: shown }">
        <component :is="Component" :key="shown.path" />
      </RouterView>
    </component>
  </main>
  <div v-if="store.problem" class="toast" role="alert"><TriangleAlert /><span>{{ store.problem }}</span><button type="button" class="icon-btn" aria-label="Close" @click="store.problem = ''"><X /></button></div>
  <FileViewer v-if="inside" />
  <QuickSearch v-if="inside" />
  <DropAnywhere v-if="inside" />
  <ConfirmDialog />
  </template>
</template>
