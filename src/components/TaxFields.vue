<script setup lang="ts">
import { BadgeCheck, LoaderCircle } from '@lucide/vue'
import { ref, watch } from 'vue'
import { COUNTRIES } from '../lib/countryCodes'
import { ID_TYPES, STATES, type TaxParty } from '../lib/einvoice'
import { checkTin, einvoiceState } from '../lib/einvoicing'

/** What an e-invoice needs to know about a company. `own` is for our own company, whose SST number is in the letterhead. */
const props = defineProps<{ tax?: TaxParty; own?: boolean }>()
const emit = defineEmits<{ change: [tax: TaxParty] }>()
const set = (key: keyof TaxParty, e: Event) => emit('change', { ...props.tax, [key]: (e.target as HTMLInputElement).value || undefined })
const states = Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1]))

const busy = ref(false)
const said = ref('')
const good = ref(false)
watch(() => [props.tax?.tin, props.tax?.idNo, props.tax?.idType], () => { said.value = '' })
async function check() {
  busy.value = true
  said.value = ''
  try {
    good.value = await checkTin(props.tax ?? {})
    said.value = good.value ? 'LHDN knows this TIN and number.' : 'LHDN does not know this TIN together with this number.'
  } catch (e) {
    good.value = false
    said.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="form">
    <label>TIN <input :value="tax?.tin" maxlength="14" placeholder="C1234567890" autocapitalize="characters" @input="set('tin', $event)" /></label>
    <label>Kind of number <select :value="tax?.idType ?? 'BRN'" @change="set('idType', $event)"><option v-for="(label, id) in ID_TYPES" :key="id" :value="id">{{ label }}</option></select></label>
    <label>Registration number <input :value="tax?.idNo" maxlength="20" placeholder="202001234567" @input="set('idNo', $event)" /></label>
    <label v-if="!own">SST number, if any <input :value="tax?.sstNo" maxlength="35" @input="set('sstNo', $event)" /></label>
    <label class="wide">Address <input :value="tax?.line1" maxlength="150" @input="set('line1', $event)" /></label>
    <label class="wide">More of the address <input :value="tax?.line2" maxlength="150" @input="set('line2', $event)" /></label>
    <label>Postcode <input :value="tax?.postcode" maxlength="12" @input="set('postcode', $event)" /></label>
    <label>City <input :value="tax?.city" maxlength="50" @input="set('city', $event)" /></label>
    <label v-if="!tax?.country || tax.country === 'MYS'">State <select :value="tax?.state ?? ''" @change="set('state', $event)"><option value="">Choose</option><option v-for="[id, label] in states" :key="id" :value="id">{{ label }}</option></select></label>
    <label v-if="!own">Country <select :value="tax?.country ?? 'MYS'" @change="set('country', $event)"><option v-for="[id, label] in COUNTRIES" :key="id" :value="id">{{ label }}</option></select></label>
    <label>Phone <input :value="tax?.phone" type="tel" maxlength="24" placeholder="+60312345678" @input="set('phone', $event)" /></label>
    <label>Email <input :value="tax?.email" type="email" maxlength="200" @input="set('email', $event)" /></label>
  </div>
  <p v-if="tax?.country && tax.country !== 'MYS'" class="muted">A customer abroad without a Malaysian TIN uses EI00000000020, and NA when there is no registration number.</p>
  <div v-if="einvoiceState === 'live' || einvoiceState === 'test'" class="row after"><button type="button" class="btn small" :disabled="busy || !tax?.tin || !tax.idNo" @click="check"><component :is="busy ? LoaderCircle : BadgeCheck" :class="{ spin: busy }" />Check TIN with LHDN</button><span v-if="said" :class="good ? 'muted' : 'loss'" role="status">{{ said }}</span></div>
</template>
