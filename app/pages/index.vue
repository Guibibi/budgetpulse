<script setup lang="ts">
definePageMeta({ layout: 'default', middleware: 'auth' })

interface PulseData {
  connected: boolean
  pulse: number
  breakdown: {
    checkingBalance: number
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
  sync: {
    lastSyncedAt: string | null
    syncStatus: 'idle' | 'syncing' | 'error'
    errorMessage: string | null
  }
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

const impulseCheck = useImpulse()
const refreshing = ref(false)

const { data: pulseData, pending: pulsePending, refresh: refreshPulse } = useFetch<PulseData>('/api/pulse')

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

const moneyFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

function formatMoney(value: number) {
  return moneyFormatter.format(value)
}

const lastSyncedLabel = computed(() => {
  const value = pulseData.value?.sync.lastSyncedAt
  if (!value) return 'Never synced'

  const syncedAt = new Date(value)
  if (Number.isNaN(syncedAt.getTime())) return 'Unknown'

  return syncedAt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
})

const syncAgeMinutes = computed(() => {
  const value = pulseData.value?.sync.lastSyncedAt
  if (!value) return Number.POSITIVE_INFINITY

  const syncedAt = new Date(value)
  if (Number.isNaN(syncedAt.getTime())) return Number.POSITIVE_INFINITY

  return (Date.now() - syncedAt.getTime()) / 60000
})

const isStale = computed(() => {
  if (!pulseData.value?.connected) return false
  return syncAgeMinutes.value > 90
})

async function refreshDashboard() {
  refreshing.value = true

  try {
    await $fetch('/api/lm/refresh', {
      method: 'POST',
      body: {
        triggerPlaidSync: false,
      },
    })
  } catch {
    // Keep stale cache UI available even if refresh fails.
  }

  await Promise.allSettled([
    refreshPulse(),
    loadDebtSummary(),
    loadSavingsSummary(),
  ])

  refreshing.value = false
}

onMounted(async () => {
  await Promise.allSettled([
    loadDebtSummary(),
    loadSavingsSummary(),
  ])
})
</script>

<template>
  <div class="bp-page-shell bp-page-shell--compact space-y-4">
    <section class="bp-motion-reveal bp-surface-panel rounded-2xl p-3 sm:p-4" style="--bp-enter-delay: 20ms">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p class="text-[0.75rem] uppercase tracking-[0.12em] text-amber-200/70">Today</p>
        <div class="flex items-center gap-2 text-[0.75rem] text-gray-400">
          <span>Last synced {{ lastSyncedLabel }}</span>
          <UBadge
            size="xs"
            :color="pulseData?.sync.syncStatus === 'error' ? 'error' : pulseData?.sync.syncStatus === 'syncing' ? 'warning' : 'neutral'"
            variant="soft"
          >
            {{ pulseData?.sync.syncStatus ?? 'idle' }}
          </UBadge>
        </div>
      </div>

      <div v-if="pulseData?.connected" class="space-y-3">
        <div class="flex flex-col items-center gap-2">
          <PulseNumber
            :pulse="pulseData.pulse"
            :breakdown="pulseData.breakdown"
            :budget-status="pulseData.budgetStatus"
            :loading="pulsePending"
          />

          <div class="flex flex-wrap items-center justify-center gap-2">
            <UButton
              color="primary"
              variant="soft"
              size="sm"
              icon="i-heroicons-sparkles"
              @click="impulseCheck.openModal()"
            >
              Impulse Check
            </UButton>
            <UButton
              color="neutral"
              variant="soft"
              size="sm"
              icon="i-heroicons-arrow-top-right-on-square"
              to="https://my.lunchmoney.app"
              target="_blank"
            >
              Open Lunch Money
            </UButton>
            <UButton
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-heroicons-arrow-path"
              :loading="refreshing"
              @click="refreshDashboard"
            >
              Refresh
            </UButton>
          </div>

          <UAlert
            v-if="isStale"
            color="warning"
            variant="soft"
            title="Data may be stale"
            description="Balances are older than 90 minutes. Refresh when you want a fresh pulse."
            class="w-full max-w-xl"
          />
          <UAlert
            v-if="pulseData.sync.errorMessage"
            color="error"
            variant="soft"
            :description="pulseData.sync.errorMessage"
            class="w-full max-w-xl"
          />
        </div>
      </div>

      <div v-else class="rounded-xl border border-amber-600/30 bg-amber-950/30 p-4 text-sm text-amber-100">
        <p class="font-semibold">Connect Lunch Money to calculate your Pulse.</p>
        <p class="mt-1 text-amber-200/80">BudgetPulse now reads account and transaction data from Lunch Money.</p>
        <UButton class="mt-3" size="sm" to="/settings" icon="i-heroicons-link">
          Connect in Settings
        </UButton>
      </div>
    </section>

    <section class="grid gap-3 md:grid-cols-2" style="--bp-enter-delay: 80ms">
      <article class="bp-motion-reveal bp-snapshot-panel bp-surface-panel rounded-xl p-3">
        <div class="mb-2.5 flex items-center justify-between">
          <h2 class="text-sm font-semibold text-gray-100">Debt</h2>
          <NuxtLink to="/debt" class="text-xs text-primary-300 hover:underline">Open debt planner</NuxtLink>
        </div>

        <div v-if="debtPending" class="space-y-2">
          <USkeleton class="h-5 w-28" />
          <USkeleton class="h-4 w-full" />
        </div>

        <template v-else>
          <p class="text-2xl font-semibold text-gray-100">{{ formatMoney(debtSummary?.totalDebt ?? 0) }}</p>
          <p class="mt-1 text-xs text-gray-400">Total credit card balance</p>
          <div class="mt-2 grid grid-cols-2 gap-2 text-xs">
            <BpMetricChip label="Monthly interest" compact>
              {{ formatMoney(debtSummary?.monthlyInterestEstimate ?? 0) }}
            </BpMetricChip>
            <BpMetricChip label="Cards tracked" compact>
              {{ debtSummary?.cards.length ?? 0 }}
            </BpMetricChip>
          </div>
        </template>
      </article>

      <article class="bp-motion-reveal bp-snapshot-panel bp-surface-panel rounded-xl p-3">
        <div class="mb-2.5 flex items-center justify-between">
          <h2 class="text-sm font-semibold text-gray-100">Savings</h2>
          <NuxtLink to="/savings" class="text-xs text-primary-300 hover:underline">Manage buckets</NuxtLink>
        </div>

        <div v-if="savingsPending" class="space-y-2">
          <USkeleton class="h-5 w-28" />
          <USkeleton class="h-4 w-full" />
        </div>

        <template v-else>
          <p class="text-2xl font-semibold text-gray-100">{{ formatMoney(savingsSummary?.totalSaved ?? 0) }}</p>
          <p class="mt-1 text-xs text-gray-400">Saved across all buckets</p>
          <div class="mt-2 grid grid-cols-2 gap-2 text-xs">
            <BpMetricChip label="Active buckets" compact>
              {{ savingsSummary?.activeBuckets ?? 0 }}
            </BpMetricChip>
            <BpMetricChip label="Monthly plan" compact>
              {{ formatMoney(savingsSummary?.monthlyContributions ?? 0) }}
            </BpMetricChip>
          </div>
        </template>
      </article>
    </section>
  </div>
</template>
