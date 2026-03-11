<script setup lang="ts">
interface BudgetCategoryDetailData {
  category: {
    id: string
    name: string
    icon: string | null
    color: string | null
    budgetAmount: number
    isEssential: boolean
  }
  month: string
  spent: number
  remaining: number
  percentUsed: number
  transactions: Array<{
    id: string
    description: string
    amount: number
    date: string
    accountName: string
    isPending: boolean
    isSimplefinSynced: boolean
  }>
}

const props = withDefaults(
  defineProps<{
    open: boolean
    categoryId: string | null
    month: string
  }>(),
  {
    categoryId: null,
  },
)

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'budget-updated'): void
}>()

const loading = ref(false)
const errorMessage = ref('')
const detail = ref<BudgetCategoryDetailData | null>(null)

const editingBudget = ref(false)
const budgetInput = ref('')
const savingBudget = ref(false)

function updateOpen(value: boolean) {
  emit('update:open', value)
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(value)
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

const progressColorClass = computed(() => {
  const percent = detail.value?.percentUsed ?? 0
  if (percent < 75) return 'bg-emerald-500'
  if (percent <= 100) return 'bg-amber-500'
  return 'bg-red-500'
})

const progressWidth = computed(() => {
  const percent = detail.value?.percentUsed ?? 0
  return `${Math.min(100, Math.max(percent, 0))}%`
})

async function fetchDetail() {
  if (!props.categoryId || !props.open) return
  loading.value = true
  errorMessage.value = ''

  try {
    detail.value = await $fetch<BudgetCategoryDetailData>(`/api/budgets/${props.categoryId}`, {
      params: { month: props.month },
    })
    budgetInput.value = String(detail.value.category.budgetAmount)
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    errorMessage.value = e?.data?.statusMessage ?? 'Could not load this category. Try again.'
    detail.value = null
  } finally {
    loading.value = false
  }
}

async function saveBudget() {
  if (!detail.value) return

  const nextBudget = Number.parseFloat(budgetInput.value)
  if (!Number.isFinite(nextBudget) || nextBudget < 0) {
    errorMessage.value = 'Enter a valid budget amount of 0 or more.'
    return
  }

  savingBudget.value = true
  errorMessage.value = ''

  try {
    await $fetch(`/api/categories/${detail.value.category.id}`, {
      method: 'PUT',
      body: {
        budgetAmount: Math.round(nextBudget * 100),
      },
    })

    detail.value.category.budgetAmount = nextBudget
    detail.value.remaining = nextBudget - detail.value.spent
    detail.value.percentUsed = nextBudget > 0 ? (detail.value.spent / nextBudget) * 100 : 0
    editingBudget.value = false
    emit('budget-updated')
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    errorMessage.value = e?.data?.statusMessage ?? 'Could not update this budget. Try again.'
  } finally {
    savingBudget.value = false
  }
}

watch(
  () => [props.open, props.categoryId, props.month] as const,
  () => {
    if (props.open && props.categoryId) {
      fetchDetail()
    } else {
      detail.value = null
      errorMessage.value = ''
      editingBudget.value = false
    }
  },
  { immediate: true },
)
</script>

<template>
  <USlideover :open="open" side="right" @update:open="updateOpen">
    <template #header>
      <div class="flex items-center gap-2">
        <span v-if="detail?.category.icon" class="text-lg">{{ detail.category.icon }}</span>
        <h3 class="text-base font-semibold text-gray-100">{{ detail?.category.name ?? 'Category' }}</h3>
      </div>
    </template>

    <div class="p-3 space-y-3">
      <div v-if="loading" class="space-y-2">
        <div class="h-4 w-40 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
        <div class="h-4 w-full rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
        <div class="h-4 w-3/4 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
      </div>

      <UAlert v-else-if="errorMessage" color="error" :description="errorMessage" />

      <template v-else-if="detail">
        <div class="bp-soft-card space-y-2 !p-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-sm text-gray-500">Monthly budget</span>
            <div v-if="!editingBudget" class="flex items-center gap-2">
              <span class="font-semibold text-gray-100">{{ formatMoney(detail.category.budgetAmount) }}</span>
              <UButton size="xs" variant="outline" color="neutral" @click="editingBudget = true">
                Edit
              </UButton>
            </div>
            <div v-else class="flex items-center gap-2">
              <UInput
                v-model="budgetInput"
                size="sm"
                type="number"
                step="0.01"
                min="0"
                class="w-28"
              />
              <UButton size="xs" :loading="savingBudget" @click="saveBudget">
                Save
              </UButton>
              <UButton
                size="xs"
                variant="ghost"
                color="neutral"
                :disabled="savingBudget"
                @click="editingBudget = false"
              >
                Cancel
              </UButton>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-1.5 text-sm">
            <div>
              <p class="text-gray-500">Spent</p>
              <p class="font-semibold text-gray-100">{{ formatMoney(detail.spent) }}</p>
            </div>
            <div>
              <p class="text-gray-500">Remaining</p>
              <p class="font-semibold text-gray-100" :class="detail.remaining < 0 ? '!text-red-400' : ''">
                {{ formatMoney(detail.remaining) }}
              </p>
            </div>
            <div>
              <p class="text-gray-500">Used</p>
              <p class="font-semibold text-gray-100">{{ Math.round(detail.percentUsed) }}%</p>
            </div>
          </div>

          <div class="h-2 overflow-hidden rounded bg-gray-800">
            <div class="h-full transition-all" :class="progressColorClass" :style="{ width: progressWidth }" />
          </div>
        </div>

        <div>
          <h4 class="font-semibold text-sm mb-1.5">Transactions This Month</h4>
          <div v-if="detail.transactions.length === 0" class="text-sm text-gray-500">
            No transactions in this category for the selected month.
          </div>
          <div
            v-else
            class="rounded-lg border border-gray-800 bg-gray-900/55 divide-y divide-gray-800/80"
          >
            <div
              v-for="tx in detail.transactions"
              :key="tx.id"
              class="px-2.5 py-1.5 flex items-start justify-between gap-2.5"
            >
              <div class="min-w-0">
                <p class="truncate text-sm font-medium text-gray-100">{{ tx.description }}</p>
                <p class="text-xs text-gray-500">
                  {{ formatDate(tx.date) }} · {{ tx.accountName }}
                  <span v-if="tx.isPending"> · Pending</span>
                </p>
              </div>
              <span class="text-sm font-semibold text-red-400">
                {{ formatMoney(tx.amount) }}
              </span>
            </div>
          </div>
        </div>
      </template>
    </div>
  </USlideover>
</template>
