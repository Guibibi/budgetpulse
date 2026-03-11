<script setup lang="ts">
import { Bar } from 'vue-chartjs'
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js'

definePageMeta({ middleware: 'auth', layout: 'default', title: 'Budget' })

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend)

interface BudgetCategory {
  id: string
  name: string
  icon: string | null
  color: string | null
  isEssential: boolean
  budgetAmount: number
  spent: number
  remaining: number
  percentUsed: number
  transactionCount: number
}

interface BudgetSummary {
  month: string
  totalBudgeted: number
  totalSpent: number
  totalUncategorized: number
  uncategorizedCount: number
  categories: BudgetCategory[]
}

interface BudgetHistory {
  months: Array<{
    month: string
    totalBudgeted: number
    totalSpent: number
  }>
}

interface BudgetSuggestion {
  categoryId: string
  categoryName: string
  avgMonthlySpend: number
  realisticBudget: number
  stretchBudget: number
  currentBudget: number
  monthsOfData: number
}

const currentMonth = ref(new Date().toISOString().slice(0, 7))

const summary = ref<BudgetSummary | null>(null)
const history = ref<BudgetHistory['months']>([])
const suggestions = ref<BudgetSuggestion[]>([])

const summaryLoading = ref(false)
const historyLoading = ref(false)
const summaryError = ref('')
const showUncategorizedAlert = ref(true)
const showUnbudgeted = ref(false)

const selectedCategoryId = ref<string | null>(null)
const detailOpen = ref(false)
const setupOpen = ref(false)

const suggestionByCategoryId = computed(() => {
  const map = new Map<string, BudgetSuggestion>()
  for (const row of suggestions.value) {
    map.set(row.categoryId, row)
  }
  return map
})

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(value)
}

function parseMonth(month: string): Date {
  const [year, monthNum] = month.split('-').map(Number)
  return new Date(Date.UTC(year, monthNum - 1, 1))
}

function formatMonthLabel(month: string) {
  return parseMonth(month).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function shiftMonth(month: string, offset: number) {
  const base = parseMonth(month)
  base.setUTCMonth(base.getUTCMonth() + offset)
  const year = base.getUTCFullYear()
  const monthNum = String(base.getUTCMonth() + 1).padStart(2, '0')
  return `${year}-${monthNum}`
}

function monthDateRange(month: string) {
  const start = parseMonth(month)
  const next = parseMonth(shiftMonth(month, 1))
  const end = new Date(next)
  end.setUTCDate(end.getUTCDate() - 1)

  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  }
}

function percentClass(percent: number) {
  if (percent < 75) return 'bg-emerald-500'
  if (percent <= 100) return 'bg-amber-500'
  return 'bg-red-500'
}

function openCategory(categoryId: string) {
  selectedCategoryId.value = categoryId
  detailOpen.value = true
}

const totalPercentUsed = computed(() => {
  if (!summary.value || summary.value.totalBudgeted <= 0) return 0
  return (summary.value.totalSpent / summary.value.totalBudgeted) * 100
})

const totalPercentClass = computed(() => percentClass(totalPercentUsed.value))
const totalPercentWidth = computed(() => `${Math.min(100, Math.max(totalPercentUsed.value, 0))}%`)
const totalRemaining = computed(() => {
  if (!summary.value) return 0
  return summary.value.totalBudgeted - summary.value.totalSpent
})
const budgetedCategoryCount = computed(() =>
  (summary.value?.categories ?? []).filter(category => category.budgetAmount > 0).length,
)
const overBudgetCount = computed(() =>
  (summary.value?.categories ?? []).filter(category => category.budgetAmount > 0 && category.percentUsed > 100).length,
)

const budgetedEssential = computed(() =>
  (summary.value?.categories ?? []).filter(category => category.budgetAmount > 0 && category.isEssential),
)

const budgetedDiscretionary = computed(() =>
  (summary.value?.categories ?? []).filter(category => category.budgetAmount > 0 && !category.isEssential),
)

const unbudgetedSpent = computed(() =>
  (summary.value?.categories ?? []).filter(category => category.budgetAmount === 0 && category.spent > 0),
)

const noBudgetsSet = computed(() =>
  summary.value?.categories.length
  && summary.value.categories.every(category => category.budgetAmount === 0),
)

const uncategorizedLink = computed(() => {
  const { startDate, endDate } = monthDateRange(currentMonth.value)
  return `/transactions?categoryId=uncategorized&startDate=${startDate}&endDate=${endDate}`
})

const chartData = computed(() => ({
  labels: history.value.map(row => formatMonthLabel(row.month)),
  datasets: [
    {
      label: 'Budgeted',
      data: history.value.map(row => row.totalBudgeted),
      backgroundColor: 'rgba(217, 119, 6, 0.08)',
      borderColor: 'rgba(217, 119, 6, 0.85)',
      borderWidth: 2,
      borderRadius: 6,
    },
    {
      label: 'Spent',
      data: history.value.map(row => row.totalSpent),
      backgroundColor: 'rgba(5, 150, 105, 0.65)',
      borderColor: 'rgba(5, 150, 105, 1)',
      borderWidth: 1,
      borderRadius: 6,
    },
  ],
}))

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'top' as const,
    },
  },
  scales: {
    y: {
      ticks: {
        callback: (value: number | string) => `$${value}`,
      },
    },
  },
}

function categoryNudge(category: BudgetCategory) {
  const suggestion = suggestionByCategoryId.value.get(category.id)
  if (!suggestion || suggestion.monthsOfData < 2 || category.budgetAmount <= 0) {
    return null
  }

  if (suggestion.avgMonthlySpend > category.budgetAmount * 1.05) {
    return `You've averaged ${formatMoney(suggestion.avgMonthlySpend)} over ${suggestion.monthsOfData} months. Consider raising this to ${formatMoney(suggestion.realisticBudget)}.`
  }

  if (suggestion.avgMonthlySpend < category.budgetAmount * 0.8) {
    const freeUp = Math.max(0, category.budgetAmount - suggestion.realisticBudget)
    return `You've averaged ${formatMoney(suggestion.avgMonthlySpend)}. Lowering to ${formatMoney(suggestion.realisticBudget)} could free up ${formatMoney(freeUp)}.`
  }

  return null
}

async function loadSummary() {
  summaryLoading.value = true
  summaryError.value = ''
  try {
    summary.value = await $fetch<BudgetSummary>('/api/budgets/summary', {
      params: { month: currentMonth.value },
    })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    summaryError.value = e?.data?.statusMessage ?? 'Could not load this month\'s budget. Try refreshing.'
    summary.value = null
  } finally {
    summaryLoading.value = false
  }
}

async function loadHistory() {
  historyLoading.value = true
  try {
    const result = await $fetch<BudgetHistory>('/api/budgets/history', {
      params: { months: 6 },
    })
    history.value = result.months
  } catch {
    history.value = []
  } finally {
    historyLoading.value = false
  }
}

async function loadSuggestions() {
  try {
    const result = await $fetch<{ suggestions: BudgetSuggestion[] }>('/api/budgets/suggestions')
    suggestions.value = result.suggestions
  } catch {
    suggestions.value = []
  }
}

async function refreshAll() {
  await Promise.all([loadSummary(), loadHistory(), loadSuggestions()])
}

async function handleSetupComplete() {
  setupOpen.value = false
  await refreshAll()
}

async function handleCategoryBudgetUpdated() {
  await Promise.all([loadSummary(), loadSuggestions()])
}

watch(currentMonth, async () => {
  showUncategorizedAlert.value = true
  await loadSummary()
})

onMounted(() => {
  refreshAll()
})
</script>

<template>
  <div class="bp-page-shell bp-page-shell--wide space-y-6">
    <section class="bp-surface-panel bp-accent-rail p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <UButton
            icon="i-heroicons-chevron-left"
            variant="outline"
            color="neutral"
            @click="currentMonth = shiftMonth(currentMonth, -1)"
          />
          <div>
            <h1 class="text-2xl font-semibold tracking-tight text-gray-100">{{ formatMonthLabel(currentMonth) }}</h1>
            <p class="text-sm text-gray-400">Plan intentionally, then track calmly.</p>
          </div>
          <UButton
            icon="i-heroicons-chevron-right"
            variant="outline"
            color="neutral"
            @click="currentMonth = shiftMonth(currentMonth, 1)"
          />
        </div>

        <UButton icon="i-heroicons-cog-6-tooth" variant="soft" @click="setupOpen = true">
          Edit Monthly Budgets
        </UButton>
      </div>

      <div class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div class="bp-metric-chip">
          <p class="bp-metric-label">Budgeted</p>
          <p class="bp-metric-value text-gray-100">{{ formatMoney(summary?.totalBudgeted ?? 0) }}</p>
        </div>
        <div class="bp-metric-chip">
          <p class="bp-metric-label">Spent</p>
          <p class="bp-metric-value text-amber-300">{{ formatMoney(summary?.totalSpent ?? 0) }}</p>
        </div>
        <div class="bp-metric-chip">
          <p class="bp-metric-label">Remaining</p>
          <p class="bp-metric-value" :class="totalRemaining >= 0 ? 'text-emerald-300' : 'text-rose-300'">
            {{ formatMoney(totalRemaining) }}
          </p>
        </div>
        <div class="bp-metric-chip">
          <p class="bp-metric-label">Over Budget</p>
          <p class="bp-metric-value" :class="overBudgetCount > 0 ? 'text-rose-300' : 'text-emerald-300'">
            {{ overBudgetCount }} / {{ budgetedCategoryCount }}
          </p>
        </div>
      </div>
    </section>

    <UAlert v-if="summaryError" color="error" :description="summaryError" />

    <UCard class="bp-surface-panel bp-accent-rail">
      <div v-if="summaryLoading && !summary" class="space-y-2">
        <div class="h-4 rounded bg-gray-800 animate-pulse" />
        <div class="h-3 rounded bg-gray-800 animate-pulse" />
      </div>
      <div v-else-if="summary" class="space-y-2">
        <p class="text-sm text-gray-400">
          Spent <span class="font-semibold text-gray-100">{{ formatMoney(summary.totalSpent) }}</span>
          of {{ formatMoney(summary.totalBudgeted) }} this month ({{ Math.round(totalPercentUsed) }}%)
        </p>
        <div class="h-3 overflow-hidden rounded bg-gray-800">
          <div class="h-full transition-all" :class="totalPercentClass" :style="{ width: totalPercentWidth }" />
        </div>
      </div>
    </UCard>

    <div
      v-if="summary && summary.uncategorizedCount > 0 && showUncategorizedAlert"
      class="bp-accent-notice flex flex-wrap items-center justify-between gap-2 rounded-lg p-3"
    >
      <p class="text-sm text-amber-100">
        {{ summary.uncategorizedCount }} uncategorized transaction{{ summary.uncategorizedCount > 1 ? 's' : '' }}
        totaling {{ formatMoney(summary.totalUncategorized) }} are not counted toward any category budget.
      </p>
      <div class="flex items-center gap-2">
        <NuxtLink :to="uncategorizedLink" class="text-sm font-medium text-amber-100 underline">
          Review uncategorized
        </NuxtLink>
        <UButton size="xs" variant="ghost" color="neutral" @click="showUncategorizedAlert = false">
          Dismiss
        </UButton>
      </div>
    </div>

    <div v-if="noBudgetsSet" class="bp-surface-panel bp-accent-rail rounded-lg p-5">
      <h2 class="text-lg font-semibold text-gray-100">Set your first monthly budgets</h2>
      <p class="mt-1 text-sm text-gray-400">
        Add target amounts by category so you can compare planned spending with actual spending.
      </p>
      <UButton class="mt-3" @click="setupOpen = true">
        Start Budget Setup
      </UButton>
    </div>

    <section class="bp-surface-panel bp-accent-rail p-4 sm:p-5">
      <h2 class="mb-3 text-lg font-semibold text-gray-100">Essential</h2>
      <div v-if="budgetedEssential.length === 0" class="text-sm text-gray-400">No essential categories have a budget yet.</div>
      <div v-else class="grid grid-cols-1 gap-3 md:grid-cols-2">
        <button
          v-for="category in budgetedEssential"
          :key="category.id"
          type="button"
          class="bp-soft-card text-left"
          @click="openCategory(category.id)"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="truncate font-semibold text-gray-100">
              <span v-if="category.icon" class="mr-1">{{ category.icon }}</span>{{ category.name }}
            </p>
            <span class="text-sm font-medium text-gray-200">{{ Math.round(category.percentUsed) }}%</span>
          </div>
          <p class="mt-1 text-sm text-gray-400">
            {{ formatMoney(category.spent) }} / {{ formatMoney(category.budgetAmount) }}
          </p>
          <div class="mt-2 h-2 overflow-hidden rounded bg-gray-800">
            <div
              class="h-full transition-all"
              :class="percentClass(category.percentUsed)"
              :style="{ width: `${Math.min(100, Math.max(category.percentUsed, 0))}%` }"
            />
          </div>
          <p v-if="categoryNudge(category)" class="text-xs text-primary-600 dark:text-primary-400 mt-2">
            {{ categoryNudge(category) }}
          </p>
        </button>
      </div>
    </section>

    <section class="bp-surface-panel bp-accent-rail p-4 sm:p-5">
      <h2 class="mb-3 text-lg font-semibold text-gray-100">Discretionary</h2>
      <div v-if="budgetedDiscretionary.length === 0" class="text-sm text-gray-400">No discretionary categories have a budget yet.</div>
      <div v-else class="grid grid-cols-1 gap-3 md:grid-cols-2">
        <button
          v-for="category in budgetedDiscretionary"
          :key="category.id"
          type="button"
          class="bp-soft-card text-left"
          @click="openCategory(category.id)"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="truncate font-semibold text-gray-100">
              <span v-if="category.icon" class="mr-1">{{ category.icon }}</span>{{ category.name }}
            </p>
            <span class="text-sm font-medium text-gray-200">{{ Math.round(category.percentUsed) }}%</span>
          </div>
          <p class="mt-1 text-sm text-gray-400">
            {{ formatMoney(category.spent) }} / {{ formatMoney(category.budgetAmount) }}
          </p>
          <div class="mt-2 h-2 overflow-hidden rounded bg-gray-800">
            <div
              class="h-full transition-all"
              :class="percentClass(category.percentUsed)"
              :style="{ width: `${Math.min(100, Math.max(category.percentUsed, 0))}%` }"
            />
          </div>
          <p v-if="categoryNudge(category)" class="text-xs text-primary-600 dark:text-primary-400 mt-2">
            {{ categoryNudge(category) }}
          </p>
        </button>
      </div>
    </section>

    <section class="bp-surface-panel bp-accent-rail p-4 sm:p-5">
      <button
        type="button"
        class="flex w-full items-center justify-between rounded-lg border border-dashed border-gray-700 p-3"
        @click="showUnbudgeted = !showUnbudgeted"
      >
        <span class="font-medium text-gray-100">Spending Without a Budget</span>
        <span class="text-sm text-gray-500">{{ showUnbudgeted ? 'Hide' : 'Show' }}</span>
      </button>

      <div v-if="showUnbudgeted" class="mt-3 space-y-2">
        <div v-if="unbudgetedSpent.length === 0" class="text-sm text-gray-400">
          No unbudgeted spending this month.
        </div>
        <div
          v-for="category in unbudgetedSpent"
          :key="category.id"
          class="flex items-center justify-between gap-2 rounded-lg border border-gray-700 bg-gray-900/60 p-3"
        >
          <div>
            <p class="font-medium text-gray-100">
              <span v-if="category.icon" class="mr-1">{{ category.icon }}</span>{{ category.name }}
            </p>
            <p class="text-xs text-gray-500">Set a budget to include this spending in monthly tracking.</p>
          </div>
          <span class="text-sm font-semibold text-rose-300">{{ formatMoney(category.spent) }}</span>
        </div>
      </div>
    </section>

    <UCard class="bp-surface-panel bp-accent-rail">
      <div class="flex items-center justify-between mb-2">
        <h2 class="text-lg font-semibold text-gray-100">Budget vs Actual Trend</h2>
        <span class="text-xs text-gray-500">Last 6 months</span>
      </div>
      <div v-if="historyLoading" class="h-64 animate-pulse rounded bg-gray-800" />
      <div v-else-if="history.length === 0" class="text-sm text-gray-400">Need more history before we can show a trend.</div>
      <ClientOnly v-else>
        <div class="h-72">
          <Bar :data="chartData" :options="chartOptions" />
        </div>
      </ClientOnly>
    </UCard>

    <BudgetCategoryDetail
      v-model:open="detailOpen"
      :category-id="selectedCategoryId"
      :month="currentMonth"
      @budget-updated="handleCategoryBudgetUpdated"
    />

    <UModal v-model:open="setupOpen" title="Edit Budgets" class="bp-modal-xl">
      <template #body>
        <BudgetSetup @complete="handleSetupComplete" />
      </template>
    </UModal>
  </div>
</template>
