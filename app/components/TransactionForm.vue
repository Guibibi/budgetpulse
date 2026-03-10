<template>
  <form class="space-y-4" @submit.prevent="handleSubmit">
    <UFormField label="Description" required>
      <UInput v-model="form.description" placeholder="e.g. Grocery store" />
    </UFormField>

    <UFormField label="Amount ($)" required>
      <UInput
        v-model.number="form.amount"
        type="number"
        step="0.01"
        placeholder="e.g. -45.00 (negative = expense)"
      />
    </UFormField>

    <UFormField label="Date" required>
      <UInput v-model="form.date" type="date" />
    </UFormField>

    <UFormField label="Account" required>
      <USelect
        v-model="form.accountId"
        :items="accountOptions"
        placeholder="Select account"
      />
    </UFormField>

    <UFormField label="Category">
      <USelect
        v-model="form.categoryId"
        :items="categoryOptions"
        placeholder="Uncategorized"
      />
    </UFormField>

    <p v-if="validationError" class="text-red-500 text-sm">{{ validationError }}</p>

    <div class="flex justify-end gap-2 pt-2">
      <UButton type="button" variant="outline" @click="$emit('cancel')">Cancel</UButton>
      <UButton type="submit">{{ submitLabel }}</UButton>
    </div>
  </form>
</template>

<script setup lang="ts">
import { buildGroupedLeafCategoryItems } from '../utils/categories'

interface Account {
  id: string
  name: string
}

interface Category {
  id: string
  name: string
  parentId?: string | null
  isAssignable?: boolean
}

interface TransactionFormData {
  description: string
  amount: number
  date: string
  accountId: string
  categoryId: string | null
}

const props = withDefaults(
  defineProps<{
    accounts: Account[]
    categories: Category[]
    initial?: Partial<TransactionFormData>
    submitLabel?: string
  }>(),
  {
    submitLabel: 'Save',
    initial: () => ({}),
  },
)

const emit = defineEmits<{
  (e: 'submit', data: TransactionFormData): void
  (e: 'cancel'): void
}>()

const today = new Date().toISOString().split('T')[0]

const form = ref<TransactionFormData>({
  description: props.initial.description ?? '',
  amount: props.initial.amount ?? 0,
  date: props.initial.date ?? today,
  accountId: props.initial.accountId ?? '',
  categoryId: props.initial.categoryId ?? null,
})

const validationError = ref('')

const accountOptions = computed(() =>
  props.accounts.map((a) => ({ label: a.name, value: a.id })),
)

const categoryOptions = computed(() =>
  buildGroupedLeafCategoryItems(props.categories, {
    emptyOption: { label: 'Uncategorized', value: '' },
  }),
)

function handleSubmit() {
  validationError.value = ''

  if (!form.value.description.trim()) {
    validationError.value = 'Description is required.'
    return
  }
  if (!form.value.amount || form.value.amount === 0) {
    validationError.value = 'Amount must be non-zero.'
    return
  }
  if (!form.value.date) {
    validationError.value = 'Date is required.'
    return
  }
  if (!form.value.accountId) {
    validationError.value = 'Account is required.'
    return
  }

  emit('submit', {
    description: form.value.description.trim(),
    amount: form.value.amount,
    date: form.value.date,
    accountId: form.value.accountId,
    categoryId: form.value.categoryId || null,
  })
}
</script>
