<script setup lang="ts">
definePageMeta({ layout: 'default', middleware: 'auth' })

interface PulseData {
  pulse: number
  isHousehold: boolean
  breakdown: {
    checkingBalance: number
    sharedCheckingBalance: number
    upcomingBills: number
    minDebtPayments: number
    debtCardCount: number
    savingsContributions: number
    savingsBucketCount: number
    pendingTransactions: number
  }
  budgetStatus: {
    totalBudgeted: number
    totalSpent: number
    percentUsed: number
  }
}

interface Transaction {
  id: string
  description: string
  amount: number
  date: string
  accountName: string
  categoryName: string | null
}

interface BudgetCategorySummary {
  id: string
  name: string
  icon: string | null
  budgetAmount: number
  spent: number
  percentUsed: number
}

interface BudgetSummaryResponse {
  month: string
  categories: BudgetCategorySummary[]
}

interface DebtOverviewSummary {
  totalDebt: number
  monthlyInterestEstimate: number
  highestEverDebt: number
  cards: Array<{ id: string }>
}

interface SavingsSummaryResponse {
  totalSaved: number
  totalTarget: number
  activeBuckets: number
  completedBuckets: number
  monthlyContributions: number
  topBuckets: Array<{
    id: string
    name: string
    icon: string | null
    progress: number
    currentAmount: number
    targetAmount: number
  }>
}

interface SubscriptionSummaryResponse {
  totalMonthly: number
  totalAnnual: number
  activeCount: number
  flaggedCount: number
  staleCount: number
  cancelledCount: number
  unconfirmedCount: number
  topSubscriptions: Array<{
    id: string
    name: string
    amount: number
    frequency: 'monthly' | 'yearly' | 'weekly'
    annualCost: number
  }>
}

interface HouseholdSummaryResponse {
  combinedPulse: number
  sharedExpensesThisMonth: {
    total: number
    byMember: Array<{
      userId: string
      name: string
      amount: number
    }>
    difference: number
  }
}

const currentMonth = new Date().toISOString().slice(0, 7)
const { data: pulseData, pending: pulsePending, refresh: refreshPulse } = useFetch<PulseData>('/api/pulse')
const {
  data: txData,
  pending: txPending,
  refresh: refreshTransactions,
} = useFetch<{ transactions: Transaction[] }>('/api/transactions', {
  params: { limit: 5 },
})
const {
  data: budgetSummary,
  pending: budgetPending,
  execute: loadBudgetSummary,
} = useFetch<BudgetSummaryResponse>('/api/budgets/summary', {
  params: { month: currentMonth },
  immediate: false,
  server: false,
})
const {
  data: debtSummary,
  pending: debtPending,
  execute: loadDebtSummary,
} = useFetch<DebtOverviewSummary>('/api/debt/overview', {
  immediate: false,
  server: false,
})
const {
  data: savingsSummary,
  pending: savingsPending,
  execute: loadSavingsSummary,
} = useFetch<SavingsSummaryResponse>('/api/savings/summary', {
  immediate: false,
  server: false,
})
const {
  data: subscriptionsSummary,
  pending: subscriptionsPending,
  execute: loadSubscriptionsSummary,
} = useFetch<SubscriptionSummaryResponse>('/api/subscriptions/summary', {
  immediate: false,
  server: false,
})
const { hasPartner, fetchHousehold } = useHousehold()
const impulseCheck = useImpulse()
const {
  data: householdSummary,
  pending: householdPending,
  execute: loadHouseholdSummary,
} = useFetch<HouseholdSummaryResponse>('/api/household/summary', {
  immediate: false,
  server: false,
})

const LazyTransactionForm = defineAsyncComponent(() => import('~/components/TransactionForm.vue'))
const showAddModal = ref(false)
const transactionFormLoading = ref(false)
const secondarySnapshotsLoading = ref(true)
const {
  data: accountsData,
  execute: loadAccounts,
} = useFetch<{ id: string; name: string; type: string }[]>('/api/accounts', { immediate: false })
const {
  data: categoriesData,
  execute: loadCategories,
} = useFetch<{ id: string; name: string }[]>('/api/categories', { immediate: false })

async function openAddTransactionModal() {
  showAddModal.value = true

  if (accountsData.value && categoriesData.value) {
    return
  }

  transactionFormLoading.value = true
  try {
    await Promise.all([loadAccounts(), loadCategories()])
  } finally {
    transactionFormLoading.value = false
  }
}

async function handleAddTransaction(form: {
  description: string
  amount: number
  date: string
  accountId: string
  categoryId: string | null
  note: string | null
}) {
  await $fetch('/api/transactions', { method: 'POST', body: form })
  showAddModal.value = false
  await Promise.all([refreshPulse(), refreshTransactions()])
}

const moneyFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const dateFormatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

function formatMoney(value: number) {
  return moneyFormatter.format(value)
}

function formatDate(dateStr: string) {
  return dateFormatter.format(new Date(dateStr))
}

async function loadSecondarySnapshots() {
  secondarySnapshotsLoading.value = true
  await Promise.allSettled([
    loadBudgetSummary(),
    loadDebtSummary(),
    loadSavingsSummary(),
    loadSubscriptionsSummary(),
  ])
  secondarySnapshotsLoading.value = false
}

const categoriesNearLimit = computed(() =>
  (budgetSummary.value?.categories ?? [])
    .filter(category => category.budgetAmount > 0)
    .sort((a, b) => b.percentUsed - a.percentUsed)
    .slice(0, 3),
)

const showDebtSnapshot = computed(() =>
  secondarySnapshotsLoading.value || (debtSummary.value?.totalDebt ?? 0) > 0,
)
const showSavingsSnapshot = computed(() =>
  secondarySnapshotsLoading.value || (savingsSummary.value?.activeBuckets ?? 0) > 0,
)
const showSubscriptionsSnapshot = computed(() =>
  secondarySnapshotsLoading.value
  || (subscriptionsSummary.value?.activeCount ?? 0) > 0
  || (subscriptionsSummary.value?.unconfirmedCount ?? 0) > 0,
)
const subscriptionsAttentionCount = computed(() =>
  (subscriptionsSummary.value?.flaggedCount ?? 0) + (subscriptionsSummary.value?.staleCount ?? 0),
)
const unconfirmedRecurringCount = computed(() => subscriptionsSummary.value?.unconfirmedCount ?? 0)
const debtProgress = computed(() => {
  if (!debtSummary.value) return 0
  const baseline = Math.max(debtSummary.value.highestEverDebt, debtSummary.value.totalDebt)
  if (baseline <= 0) return 0
  const paid = baseline - debtSummary.value.totalDebt
  return Math.max(0, Math.min(100, (paid / baseline) * 100))
})

const householdCoverageText = computed(() => {
  if (!householdSummary.value) return ''
  const byMember = householdSummary.value.sharedExpensesThisMonth.byMember
  if (byMember.length < 2) return ''
  const first = byMember[0]
  const second = byMember[1]
  if (!first || !second) return ''

  const difference = householdSummary.value.sharedExpensesThisMonth.difference
  if (difference === 0) {
    return `${first.name} and ${second.name} split shared expenses evenly.`
  }

  if (difference > 0) {
    return `${first.name} covered ${formatMoney(Math.abs(difference))} more.`
  }

  return `${second.name} covered ${formatMoney(Math.abs(difference))} more.`
})

onMounted(async () => {
  const snapshotsTask = loadSecondarySnapshots()
  await fetchHousehold()
  if (hasPartner.value) {
    await loadHouseholdSummary()
  }
  await snapshotsTask
})
</script>

<template>
  <div class="bp-page-shell bp-page-shell--compact space-y-4">
    <!-- Pulse section -->
    <div class="bp-motion-reveal flex flex-col items-center pt-2 pb-1" style="--bp-enter-delay: 20ms">
      <PulseNumber
        v-if="pulseData"
        :pulse="pulseData.pulse"
        :breakdown="pulseData.breakdown"
        :budget-status="pulseData.budgetStatus"
        :loading="pulsePending"
      />
      <div v-else-if="pulsePending" class="flex flex-col items-center">
        <div class="h-52 w-52 rounded-full bg-gray-800 animate-pulse" />
        <p class="mt-3 text-xs text-gray-400">Calculating your Pulse...</p>
      </div>
      <div v-else class="flex flex-col items-center">
        <div class="flex h-52 w-52 items-center justify-center rounded-full bg-gray-800">
          <p class="text-gray-400 text-sm text-center px-4">Add a checking account in Settings to calculate your Pulse.</p>
        </div>
      </div>
      <UButton
        class="mt-3 bp-quiet-action"
        color="primary"
        variant="soft"
        size="sm"
        icon="i-heroicons-sparkles"
        @click="impulseCheck.openModal()"
      >
        Impulse Check
      </UButton>
    </div>

    <!-- Household snapshot -->
    <div
      v-if="hasPartner"
      class="bp-motion-reveal bp-snapshot-panel bp-surface-panel rounded-xl p-2.5"
      style="--bp-enter-delay: 90ms"
    >
      <div class="mb-2.5 flex items-center justify-between">
        <h2 class="text-base font-semibold text-gray-100">Household</h2>
        <NuxtLink to="/household" class="text-sm text-primary-300 hover:underline">
          View household details →
        </NuxtLink>
      </div>

      <div v-if="householdPending" class="space-y-2">
        <div class="h-8 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
      </div>
      <div v-else-if="householdSummary" class="space-y-2">
        <p class="text-sm text-gray-300">
          Combined pulse:
          <span class="font-semibold text-gray-100">{{ formatMoney(householdSummary.combinedPulse) }}</span>
        </p>
        <p class="text-sm text-gray-300">
          Shared expenses this month:
          <span class="font-semibold text-gray-100">{{ formatMoney(householdSummary.sharedExpensesThisMonth.total) }}</span>
        </p>
        <p class="text-xs text-gray-500">
          {{ householdCoverageText }}
        </p>
      </div>
    </div>

    <!-- Budget snapshot -->
    <div class="bp-motion-reveal bp-snapshot-panel bp-surface-panel rounded-xl p-2.5" style="--bp-enter-delay: 130ms">
      <div class="mb-2.5 flex items-center justify-between">
        <h2 class="text-base font-semibold text-gray-100">Budget Snapshot</h2>
        <NuxtLink to="/budget" class="text-sm text-primary-300 hover:underline">
          Open monthly budget →
        </NuxtLink>
      </div>

      <div v-if="secondarySnapshotsLoading || budgetPending" class="space-y-2">
        <div v-for="i in 3" :key="i" class="h-10 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
      </div>
      <div
        v-else-if="categoriesNearLimit.length > 0"
        class="divide-y divide-gray-100 dark:divide-gray-800"
      >
        <div
          v-for="category in categoriesNearLimit"
          :key="category.id"
          class="bp-inline-row py-2 flex items-center justify-between gap-2"
        >
          <p class="text-sm font-medium text-gray-100">
            <span v-if="category.icon" class="mr-1">{{ category.icon }}</span>{{ category.name }}
          </p>
          <p class="text-sm text-gray-300">
            {{ formatMoney(category.spent) }} / {{ formatMoney(category.budgetAmount) }}
            ({{ Math.round(category.percentUsed) }}%)
          </p>
        </div>
      </div>
      <p v-else class="text-sm text-gray-500">
        No category budgets yet. Add budgets to start tracking monthly limits.
      </p>
    </div>

    <!-- Savings snapshot -->
    <div
      v-if="showSavingsSnapshot"
      class="bp-motion-reveal bp-snapshot-panel bp-surface-panel rounded-xl p-2.5"
      style="--bp-enter-delay: 170ms"
    >
      <div class="mb-2.5 flex items-center justify-between">
        <h2 class="text-base font-semibold text-gray-100">Savings Goals</h2>
        <NuxtLink to="/savings" class="text-sm text-primary-300 hover:underline">
          View all goals →
        </NuxtLink>
      </div>

      <div v-if="secondarySnapshotsLoading || savingsPending" class="space-y-2">
        <div v-for="i in 3" :key="i" class="h-10 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
      </div>
      <div v-else-if="savingsSummary" class="space-y-3">
        <div class="space-y-2">
          <div
            v-for="bucket in savingsSummary.topBuckets"
            :key="bucket.id"
            class="bp-inline-row rounded-lg border border-gray-800 p-2.5"
          >
            <div class="flex items-center justify-between gap-2">
              <p class="text-sm font-medium text-gray-100 truncate">
                <span v-if="bucket.icon" class="mr-1">{{ bucket.icon }}</span>{{ bucket.name }}
              </p>
              <p class="text-xs font-semibold text-gray-300">{{ Math.round(bucket.progress) }}%</p>
            </div>
            <div class="mt-2 h-1.5 rounded bg-gray-800 overflow-hidden">
              <div class="h-full bg-amber-500 transition-all duration-500" :style="{ width: `${bucket.progress}%` }" />
            </div>
          </div>
        </div>

        <p class="text-sm text-gray-300">
          Total saved:
          <span class="font-semibold text-gray-100">{{ formatMoney(savingsSummary.totalSaved) }}</span>
          / {{ formatMoney(savingsSummary.totalTarget) }}
        </p>
      </div>
    </div>

    <!-- Debt snapshot -->
    <div
      v-if="showDebtSnapshot"
      class="bp-motion-reveal bp-snapshot-panel bp-surface-panel rounded-xl p-2.5"
      style="--bp-enter-delay: 210ms"
    >
      <div class="mb-2.5 flex items-center justify-between">
        <h2 class="text-base font-semibold text-gray-100">Debt Snapshot</h2>
        <NuxtLink to="/debt" class="text-sm text-primary-300 hover:underline">
          Open debt plan →
        </NuxtLink>
      </div>

      <div v-if="secondarySnapshotsLoading || debtPending" class="space-y-2">
        <div class="h-8 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
      </div>
      <div v-else-if="debtSummary" class="space-y-2.5">
        <p class="text-sm text-gray-300">
          Total debt:
          <span class="font-semibold text-gray-100">{{ formatMoney(debtSummary.totalDebt) }}</span>
          • Monthly interest:
          <span class="font-semibold text-gray-100">{{ formatMoney(debtSummary.monthlyInterestEstimate) }}</span>
        </p>
        <div class="h-2 rounded bg-gray-800 overflow-hidden">
          <div class="h-full bg-emerald-500 transition-all duration-500" :style="{ width: `${debtProgress}%` }" />
        </div>
        <p class="text-xs text-gray-500">
          {{ Math.round(debtProgress) }}% paid off from your tracked peak debt.
        </p>
      </div>
    </div>

    <!-- Subscriptions snapshot -->
    <div
      v-if="showSubscriptionsSnapshot"
      class="bp-motion-reveal bp-snapshot-panel bp-surface-panel rounded-xl p-2.5"
      style="--bp-enter-delay: 250ms"
    >
      <div class="mb-2.5 flex items-center justify-between">
        <h2 class="text-base font-semibold text-gray-100">Subscriptions</h2>
        <NuxtLink to="/subscriptions" class="text-sm text-primary-300 hover:underline">
          View all subscriptions →
        </NuxtLink>
      </div>

      <div v-if="secondarySnapshotsLoading || subscriptionsPending" class="space-y-2">
        <div class="h-8 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
      </div>
      <div v-else-if="subscriptionsSummary" class="space-y-2.5">
        <p class="text-sm text-gray-300">
          You spend
          <span class="font-semibold text-gray-100">{{ formatMoney(subscriptionsSummary.totalMonthly) }}/mo</span>
          on subscriptions
          <span v-if="subscriptionsAttentionCount > 0" class="ml-1 text-amber-600 dark:text-amber-300">
            • {{ subscriptionsAttentionCount }} need attention
          </span>
        </p>

        <div class="space-y-2">
          <div
            v-for="subscription in subscriptionsSummary.topSubscriptions.slice(0, 3)"
            :key="subscription.id"
            class="bp-inline-row flex items-center justify-between gap-2 rounded-lg border border-gray-800 px-2.5 py-1.5"
          >
            <p class="truncate text-sm font-medium text-gray-100">{{ subscription.name }}</p>
            <p class="whitespace-nowrap text-sm text-gray-300">
              {{ formatMoney(subscription.annualCost / 12) }}/mo
            </p>
          </div>
        </div>

        <NuxtLink
          v-if="unconfirmedRecurringCount > 0"
          to="/subscriptions?review=recurring"
          class="bp-accent-notice block rounded-lg px-3 py-2 text-sm text-amber-100 transition-colors hover:text-amber-50"
        >
          ◈ {{ unconfirmedRecurringCount }} recurring pattern{{ unconfirmedRecurringCount === 1 ? '' : 's' }} detected. Review now →
        </NuxtLink>
      </div>
    </div>

    <!-- Quick action -->
      <div class="bp-motion-reveal flex justify-center" style="--bp-enter-delay: 290ms">
      <UButton
        class="bp-quick-action"
        size="sm"
        icon="i-heroicons-plus"
        @click="openAddTransactionModal"
      >
        Add Transaction
      </UButton>
    </div>

    <!-- Recent transactions -->
    <div class="bp-motion-reveal" style="--bp-enter-delay: 330ms">
      <div class="flex items-center justify-between mb-3">
        <h2 class="text-base font-semibold text-gray-100">Recent Transactions</h2>
        <NuxtLink to="/transactions" class="text-sm text-primary-300 hover:underline">
          View all transactions
        </NuxtLink>
      </div>

      <div v-if="txPending" class="space-y-2">
        <div
          v-for="i in 5"
          :key="i"
          class="h-14 bg-gray-100 dark:bg-gray-800 rounded-lg animate-pulse"
        />
      </div>

      <div
        v-else-if="txData?.transactions?.length"
        class="bp-snapshot-panel bp-surface-panel rounded-xl divide-y divide-gray-800/80"
      >
        <div
          v-for="tx in txData.transactions"
          :key="tx.id"
          class="bp-transaction-row flex items-center justify-between px-2.5 py-1.5"
        >
          <div class="flex-1 min-w-0">
            <p class="text-sm font-medium text-gray-100 truncate">{{ tx.description }}</p>
            <p class="text-xs text-gray-400">
              {{ formatDate(tx.date) }} · {{ tx.accountName }}
              <span v-if="tx.categoryName"> · {{ tx.categoryName }}</span>
            </p>
          </div>
          <span
            class="text-sm font-semibold ml-4"
            :class="tx.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'"
          >
            {{ tx.amount >= 0 ? '+' : '' }}{{ formatMoney(tx.amount) }}
          </span>
        </div>
      </div>

      <div v-else class="bp-snapshot-panel bp-empty-surface bp-surface-panel rounded-xl p-4 text-center">
        <UIcon name="i-heroicons-banknotes" class="mx-auto mb-1.5 h-9 w-9 text-gray-500" />
        <p class="text-sm text-gray-400">No transactions yet</p>
        <p class="mt-1 text-xs text-gray-500">Add your first transaction to start tracking your spending.</p>
      </div>
    </div>

    <!-- Add Transaction Modal -->
    <UModal v-model:open="showAddModal" title="Add Transaction" class="bp-modal-form">
      <template #body>
        <div v-if="transactionFormLoading" class="space-y-2 py-2">
          <div class="h-10 animate-pulse rounded bg-gray-800/80" />
          <div class="h-10 animate-pulse rounded bg-gray-800/80" />
          <div class="h-10 animate-pulse rounded bg-gray-800/80" />
        </div>
        <LazyTransactionForm
          v-else
          :accounts="accountsData ?? []"
          :categories="categoriesData ?? []"
          @submit="handleAddTransaction"
          @cancel="showAddModal = false"
        />
      </template>
    </UModal>
  </div>
</template>

<style scoped>
.bp-motion-reveal {
  opacity: 0;
  transform: translateY(0.75rem);
  animation: bp-dashboard-reveal 560ms var(--bp-ease-out-expo) forwards;
  animation-delay: var(--bp-enter-delay, 0ms);
}

.bp-snapshot-panel {
  border-left-width: 2px;
  border-left-color: color-mix(in oklch, var(--color-primary-500) 68%, var(--color-gray-300) 32%);
  transition:
    transform 220ms var(--bp-ease-out-quint),
    border-color 220ms var(--bp-ease-out-quint),
    box-shadow 220ms var(--bp-ease-out-quint);
}

.bp-inline-row {
  border-radius: 0.7rem;
  transition:
    transform 180ms var(--bp-ease-out-quart),
    background-color 180ms var(--bp-ease-out-quart);
}

.bp-transaction-row {
  transition:
    transform 180ms var(--bp-ease-out-quart),
    background-color 180ms var(--bp-ease-out-quart);
}

.bp-quiet-action,
.bp-quick-action {
  transition:
    transform 160ms var(--bp-ease-out-quint),
    box-shadow 180ms var(--bp-ease-out-quint);
}

.bp-empty-surface {
  border-left-color: color-mix(in oklch, var(--color-gray-300) 46%, transparent);
}

@media (hover: hover) and (pointer: fine) {
  .bp-snapshot-panel:hover {
    transform: translateY(-2px);
    border-color: color-mix(in oklch, var(--color-primary-400) 40%, var(--color-gray-300));
    box-shadow: 0 18px 32px -26px color-mix(in oklch, black 82%, var(--color-primary-800));
  }

  .bp-inline-row:hover,
  .bp-transaction-row:hover {
    transform: translateX(0.15rem);
    background: color-mix(in oklch, var(--color-primary-900) 16%, transparent);
  }

  .bp-quiet-action:hover,
  .bp-quick-action:hover {
    transform: translateY(-1px);
    box-shadow: 0 12px 24px -18px color-mix(in oklch, black 74%, var(--color-primary-700));
  }

  .bp-quiet-action:active,
  .bp-quick-action:active {
    transform: scale(0.985);
  }
}

@media (prefers-reduced-motion: reduce) {
  .bp-motion-reveal {
    opacity: 1;
    transform: none;
    animation: none;
  }
}

@keyframes bp-dashboard-reveal {
  from {
    opacity: 0;
    transform: translateY(0.75rem);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
