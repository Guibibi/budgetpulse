<template>
  <form class="space-y-3" @submit.prevent="handleSubmit">
    <UFormField label="Description" required>
      <UInput v-model="form.description" size="sm" placeholder="e.g. Grocery store or paycheck" />
    </UFormField>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <UFormField label="Amount" required>
        <UInput
          v-model.number="form.amount"
          size="sm"
          type="number"
          step="0.01"
          placeholder="e.g. -45.00 for spending, 1200.00 for income"
        />
      </UFormField>

      <UFormField label="Date" required>
        <UPopover>
          <UButton
            type="button"
            color="neutral"
            variant="outline"
            icon="i-heroicons-calendar-days"
            size="sm"
            class="w-full min-w-44 justify-start"
          >
            {{ formatDateLabel(form.date) }}
          </UButton>
          <template #content="{ close }">
            <UCalendar
              v-model="dateValue"
              month-controls
              year-controls
              @update:model-value="close()"
            />
          </template>
        </UPopover>
      </UFormField>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
      <UFormField label="Account" required>
        <USelect
          v-model="form.accountId"
          size="sm"
          :items="accountOptions"
          placeholder="Choose an account"
        />
      </UFormField>

      <UFormField label="Category">
        <USelect
          v-model="form.categoryId"
          size="sm"
          :items="categoryOptions"
          placeholder="Leave uncategorized"
        />
      </UFormField>
    </div>

    <UFormField label="Note">
      <UInput v-model="form.note" size="sm" placeholder="What was this for?" />
    </UFormField>

    <p v-if="validationError" class="text-red-500 text-sm">{{ validationError }}</p>

    <div class="flex justify-end gap-2 pt-1">
      <UButton type="button" size="sm" variant="outline" @click="$emit('cancel')">Cancel</UButton>
      <UButton type="submit" size="sm">{{ submitLabel }}</UButton>
    </div>
  </form>
</template>

<script setup lang="ts">
import { parseDate, type DateValue } from '@internationalized/date'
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
  categoryId: string
  note: string
}

interface TransactionSubmitData {
  description: string
  amount: number
  date: string
  accountId: string
  categoryId: string | null
  note: string | null
}

const NO_CATEGORY_VALUE = '__no_category__'
const NO_ACCOUNT_VALUE = '__no_account__'

const props = withDefaults(
  defineProps<{
    accounts: Account[]
    categories: Category[]
    initial?: Partial<TransactionSubmitData>
    submitLabel?: string
  }>(),
  {
    submitLabel: 'Save transaction',
    initial: () => ({}),
  },
)

const emit = defineEmits<{
  (e: 'submit', data: TransactionSubmitData): void
  (e: 'cancel'): void
}>()

const today = new Date().toISOString().split('T')[0]

const form = ref<TransactionFormData>({
  description: props.initial.description ?? '',
  amount: props.initial.amount ?? 0,
  date: props.initial.date ?? today,
  accountId: props.initial.accountId ?? NO_ACCOUNT_VALUE,
  categoryId: props.initial.categoryId ?? NO_CATEGORY_VALUE,
  note: props.initial.note ?? '',
})

const validationError = ref('')

const accountOptions = computed(() =>
  [
    { label: 'Select account', value: NO_ACCOUNT_VALUE },
    ...props.accounts.map((a) => ({ label: a.name, value: a.id })),
  ],
)

const categoryOptions = computed(() =>
  buildGroupedLeafCategoryItems(props.categories, {
    emptyOption: { label: 'Uncategorized', value: NO_CATEGORY_VALUE },
  }),
)

function toDateValue(value: string): DateValue {
  try {
    return parseDate(value)
  } catch {
    return parseDate(today)
  }
}

const dateValue = computed<DateValue>({
  get: () => toDateValue(form.value.date),
  set: (value) => {
    form.value.date = value.toString()
  },
})

function formatDateLabel(value: string) {
  const safeValue = value.includes('T') ? value : `${value}T00:00:00`
  const date = new Date(safeValue)
  if (Number.isNaN(date.getTime())) return 'Choose a date'
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function handleSubmit() {
  validationError.value = ''

  if (!form.value.description.trim()) {
    validationError.value = 'Add a description so you can recognize this transaction later.'
    return
  }
  if (!form.value.amount || form.value.amount === 0) {
    validationError.value = 'Enter an amount other than 0. Use negative for spending and positive for income.'
    return
  }
  if (!form.value.date) {
    validationError.value = 'Choose a date for this transaction.'
    return
  }
  if (!form.value.accountId || form.value.accountId === NO_ACCOUNT_VALUE) {
    validationError.value = 'Choose the account this transaction belongs to.'
    return
  }

  emit('submit', {
    description: form.value.description.trim(),
    amount: form.value.amount,
    date: form.value.date,
    accountId: form.value.accountId,
    categoryId: form.value.categoryId === NO_CATEGORY_VALUE ? null : form.value.categoryId,
    note: form.value.note.trim() || null,
  })
}
</script>
