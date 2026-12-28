<script setup lang="ts">
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, Pause, Plane, Play, Ship, TriangleAlert } from '@lucide/vue'
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandMark from '../components/BrandMark.vue'
import type { Inset } from '../lib/globe'
import { VERSION } from '../config'
import { FEATURED, TOUR } from '../lib/tour'
import { useSessionStore } from '../stores/session'

const ShipmentGlobe = defineAsyncComponent(() => import('../components/ShipmentGlobe.vue'))
const session = useSessionStore()
const route = useRoute()
const router = useRouter()
const email = ref('')
const password = ref('')
const visible = ref(false)
const capsLock = ref(false)
const error = ref('')
const busy = ref(false)
const passwordBox = ref<HTMLInputElement>()

async function signIn() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await session.signIn(email.value, password.value)
    // Straight to the globe, except from a link to one job.
    if (!route.path.startsWith('/jobs/')) router.replace('/')
  } catch (e) {
    error.value = (e as Error).message
    busy.value = false
    await nextTick()
    passwordBox.value?.select()
  } finally {
    busy.value = false
  }
}
const checkCaps = (e: KeyboardEvent) => (capsLock.value = e.getModifierState?.('CapsLock') ?? false)

// The globe goes from route to route, until someone picks one.
const NEXT_MS = 8000
const routes = FEATURED.map((id) => TOUR.find((v) => v.id === id)!)
const featured = ref<string | null>(null)
const playing = ref(!matchMedia('(prefers-reduced-motion: reduce)').matches)
const picked = ref(false)
const running = computed(() => playing.value && !picked.value && !busy.value)
let timer = 0
onMounted(() => {
  timer = window.setInterval(() => {
    if (!running.value || document.hidden) return
    const stops = [null, ...FEATURED]
    featured.value = stops[(stops.indexOf(featured.value) + 1) % stops.length] ?? null
  }, NEXT_MS)
})
onBeforeUnmount(() => clearInterval(timer))
function pick(id: string | null) {
  picked.value = !!id && id !== featured.value
  featured.value = picked.value ? id : null
}

// The space that the words and buttons take up, so the globe stays clear of them.
const words = ref<HTMLElement>()
const inset = ref<Inset>()
const observer = new ResizeObserver(() => (inset.value = { top: 24, right: 0, bottom: words.value!.offsetHeight + 44, left: 0 }))
onMounted(() => observer.observe(words.value!))
onBeforeUnmount(() => observer.disconnect())
</script>

<template>
  <div class="home sign-in">
    <section class="scene" aria-label="Example routes">
      <ShipmentGlobe :voyages="TOUR" :selected="featured" :inset="inset" :tour="playing ? 'playing' : 'paused'" :close="busy" @select="pick" />
      <button type="button" class="scene-pause" :aria-label="playing ? 'Pause animation' : 'Play animation'" :title="playing ? 'Pause animation' : 'Play animation'" @click="playing = !playing"><Pause v-if="playing" /><Play v-else /></button>
      <div ref="words" class="scene-text">
        <h2>Every shipment, in one place</h2>
        <p>Follow imports and exports from port to port, with their documents and costs.</p>
        <div class="scene-routes" role="group" aria-label="Fly to an example route">
          <button v-for="r in routes" :key="r.id" type="button" :class="r.direction" :aria-pressed="featured === r.id" @click="pick(r.id)">
            <span class="tile"><Plane v-if="r.air" /><Ship v-else /></span>
            <span><small>{{ r.air ? 'Air' : 'Sea' }} {{ r.direction }}</small><strong>{{ r.from.name }} <ArrowRight aria-label="to" /> {{ r.to.name }}</strong></span>
          </button>
        </div>
      </div>
    </section>

    <section class="gate">
      <form class="login" :class="{ wrong: error }" @submit.prevent="signIn">
        <BrandMark />
        <div>
          <h1>Welcome back</h1>
          <p class="muted">Sign in to see your shipments.</p>
        </div>
        <label>Email
          <span class="with-icon"><Mail /><input v-model="email" type="email" autocomplete="username" required :disabled="busy" /></span>
        </label>
        <div class="field">
          <label for="password">Password</label>
          <span class="with-icon"><LockKeyhole /><input id="password" ref="passwordBox" v-model="password" :type="visible ? 'text' : 'password'" autocomplete="current-password" required :disabled="busy" @keydown="checkCaps" @keyup="checkCaps" @blur="capsLock = false" />
            <button type="button" class="icon-btn" :aria-label="visible ? 'Hide password' : 'Show password'" :title="visible ? 'Hide password' : 'Show password'" @click="visible = !visible"><EyeOff v-if="visible" /><Eye v-else /></button></span>
          <small v-if="capsLock" role="status">Caps Lock is on</small>
        </div>
        <p v-if="error" class="error" role="alert"><TriangleAlert />{{ error }}</p>
        <button class="btn primary" :disabled="busy"><LoaderCircle v-if="busy" class="spin" />{{ busy ? 'Signing in…' : 'Sign in' }}<ArrowRight v-if="!busy" class="go" /></button>
        <p class="muted help">No account, or forgot your password? Ask the person who manages this app.<small v-if="VERSION">Version {{ VERSION }}</small></p>
      </form>
    </section>
  </div>
</template>
