<script setup lang="ts">
import { Building2, Check } from '@lucide/vue'
import { onMounted, reactive, ref } from 'vue'
import { company, companyShared, loadCompany, saveCompany } from '../lib/company'
import { isShared } from '../config'

/** What is printed at the top of every document. */
defineProps<{ /** Also asks for the bank details, which are printed on invoices. */ payment?: boolean }>()
const emit = defineEmits<{ ready: [] }>()
const letterhead = reactive({ ...company.value })
const editing = ref(false)
const busy = ref(false)
const error = ref('')

onMounted(async () => {
  await loadCompany().catch((e) => (error.value = `The letterhead can't be loaded. ${(e as Error).message}`))
  Object.assign(letterhead, company.value)
  editing.value = !company.value.details
  emit('ready')
})
async function save() {
  busy.value = true
  error.value = ''
  try {
    const { name, details, payment, sstNo } = letterhead
    await saveCompany({ name, details, payment, sstNo: sstNo?.trim() })
    editing.value = false
  } catch (e) {
    error.value = `The letterhead was not saved. ${(e as Error).message}`
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="make-head"><h2><Building2 />Letterhead</h2><button v-if="!editing" type="button" class="btn small" @click="editing = true">Change</button></div>
  <template v-if="editing">
    <div class="form make-form">
      <label class="wide">Company name <input v-model="letterhead.name" maxlength="120" /></label>
      <label class="wide">Address, registration number, phone and email <textarea v-model="letterhead.details" rows="3" maxlength="600" /></label>
      <label v-if="payment" class="wide">SST registration number, if you have one <input v-model="letterhead.sstNo" maxlength="35" placeholder="Without it, no SST is charged" /></label>
      <label v-if="payment" class="wide">Payment details, printed on invoices <textarea v-model="letterhead.payment" rows="3" maxlength="600" placeholder="Bank, account number and payment terms" /></label>
    </div>
    <div class="row after"><button type="button" class="btn small primary" :disabled="busy" @click="save"><Check />Use this letterhead</button><button type="button" class="btn small" @click="editing = false">Cancel</button></div>
  </template>
  <p v-else class="muted make-plain">{{ company.name }}{{ company.details ? `\n${company.details}` : '' }}{{ payment && company.sstNo ? `\nSST no ${company.sstNo}` : '' }}</p>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-if="isShared && !companyShared" class="notice warn">Only kept in this browser. To share it with everyone, run supabase/schema.sql in Supabase again.</p>
</template>
