<script setup lang="ts">
definePageMeta({ middleware: 'auth', title: 'Household' })

interface HouseholdSummary {
  combinedPulse: number
  members: Array<{
    id: string
    name: string
    personalPulse: number
  }>
  sharedAccountCount: number
  sharedExpensesThisMonth: {
    total: number
    byMember: Array<{
      userId: string
      name: string
      amount: number
    }>
    difference: number
  }
  sharedBudgetStatus: {
    totalBudgeted: number
    totalSpent: number
    percentUsed: number
  }
  sharedAccounts: Array<{
    id: string
    name: string
    type: string
    visibility: 'shared' | 'private' | 'balance_only'
    balance: number
    ownerName: string | null
  }>
  sharedSavingsGoals: Array<{
    id: string
    name: string
    icon: string | null
    currentAmount: number
    targetAmount: number
    monthlyContribution: number
    progress: number
    status: string
  }>
}

const { household, hasPartner, fetchHousehold } = useHousehold()
const { data: summary, pending, refresh } = useFetch<HouseholdSummary>('/api/household/summary')

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value)
}

const differenceText = computed(() => {
  const difference = summary.value?.sharedExpensesThisMonth?.difference ?? 0
  if (difference === 0) return 'Both members covered equal shared expenses this month.'

  const first = summary.value?.sharedExpensesThisMonth.byMember[0]
  const second = summary.value?.sharedExpensesThisMonth.byMember[1]
  if (!first || !second) return ''

  if (difference > 0) {
    return `${first.name} covered ${formatMoney(Math.abs(difference))} more in shared expenses.`
  }

  return `${second.name} covered ${formatMoney(Math.abs(difference))} more in shared expenses.`
})

onMounted(async () => {
  await fetchHousehold()
  await refresh()
})
</script>

<template>
  <div class="bp-page-shell bp-page-shell--wide space-y-4">
    <div class="flex items-center justify-between gap-2">
      <div>
        <h1 class="text-xl font-semibold text-gray-100">Household</h1>
        <p class="text-xs uppercase tracking-[0.1em] text-gray-500">{{ household?.name ?? 'Household overview' }}</p>
      </div>
      <UButton size="sm" icon="i-heroicons-arrow-path" variant="outline" @click="() => refresh()">Refresh</UButton>
    </div>

    <BpPanelSection v-if="pending">
      <p class="text-sm text-gray-400">Loading household overview...</p>
    </BpPanelSection>

    <BpPanelSection v-else-if="!hasPartner">
      <div class="space-y-2">
        <h2 class="text-base font-semibold text-gray-100">No partner linked yet</h2>
        <p class="text-sm text-gray-400">
          Invite your partner from Settings to share accounts, split expenses, and see a combined Pulse.
        </p>
        <NuxtLink to="/settings" class="text-sm text-primary-300 hover:underline">
          Open Household Settings →
        </NuxtLink>
      </div>
    </BpPanelSection>

    <template v-else-if="summary">
      <BpPanelSection>
        <h2 class="text-base font-semibold text-gray-100">Combined Pulse</h2>
        <p class="mt-1 text-xl font-semibold text-gray-100">{{ formatMoney(summary.combinedPulse) }}</p>
        <p class="mt-1 text-sm text-gray-400">Together, this is what you can safely spend right now.</p>
        <div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div
            v-for="member in summary.members"
            :key="member.id"
            class="rounded-md border border-gray-700/80 px-2.5 py-1.5"
          >
            <p class="text-xs uppercase tracking-[0.08em] text-gray-500">{{ member.name }}</p>
            <p class="text-base font-semibold text-gray-100">{{ formatMoney(member.personalPulse) }}</p>
          </div>
        </div>
      </BpPanelSection>

      <BpPanelSection>
        <h2 class="mb-2 text-base font-semibold text-gray-100">Shared Expenses This Month</h2>
        <p class="mb-2 text-sm text-gray-300">
          Total: <strong>{{ formatMoney(summary.sharedExpensesThisMonth.total) }}</strong>
        </p>
        <div class="space-y-1.5">
          <div
            v-for="member in summary.sharedExpensesThisMonth.byMember"
            :key="member.userId"
            class="flex items-center justify-between rounded-md border border-gray-700/80 px-2.5 py-1.5"
          >
            <span class="text-sm text-gray-200">{{ member.name }}</span>
            <span class="text-sm font-medium text-gray-100">{{ formatMoney(member.amount) }}</span>
          </div>
        </div>
        <p class="mt-2 text-xs text-gray-500">{{ differenceText }}</p>
      </BpPanelSection>

      <BpPanelSection>
        <h2 class="mb-2 text-base font-semibold text-gray-100">Shared Budget Status</h2>
        <p class="text-sm text-gray-300">
          {{ formatMoney(summary.sharedBudgetStatus.totalSpent) }}
          of
          {{ formatMoney(summary.sharedBudgetStatus.totalBudgeted) }}
          used ({{ Math.round(summary.sharedBudgetStatus.percentUsed) }}%).
        </p>
      </BpPanelSection>

      <BpPanelSection>
        <h2 class="mb-2 text-base font-semibold text-gray-100">Shared Accounts</h2>
        <div v-if="summary.sharedAccounts.length === 0" class="space-y-2 text-sm text-gray-500">
          <p>No shared accounts yet.</p>
          <NuxtLink to="/settings" class="text-primary-300 hover:underline">
            Share accounts from Settings →
          </NuxtLink>
        </div>
        <div v-else class="space-y-1.5">
          <div
            v-for="account in summary.sharedAccounts"
            :key="account.id"
            class="flex items-center justify-between rounded-md border border-gray-700/80 px-2.5 py-1.5"
          >
            <div>
              <p class="text-sm font-medium text-gray-100">{{ account.name }}</p>
              <p class="text-xs text-gray-500">
                {{ account.ownerName ?? 'Unknown owner' }} · {{ account.visibility === 'balance_only' ? 'Balance only' : 'Shared' }}
              </p>
            </div>
            <p class="text-sm font-medium text-gray-100">{{ formatMoney(account.balance) }}</p>
          </div>
        </div>
      </BpPanelSection>

      <BpPanelSection>
        <h2 class="mb-2 text-base font-semibold text-gray-100">Shared Savings Goals</h2>
        <div v-if="summary.sharedSavingsGoals.length === 0" class="text-sm text-gray-500">
          No shared savings goals yet.
        </div>
        <div v-else class="space-y-2">
          <div
            v-for="bucket in summary.sharedSavingsGoals"
            :key="bucket.id"
            class="rounded-md border border-gray-700/80 px-2.5 py-2"
          >
            <div class="flex items-center justify-between gap-3">
              <p class="text-sm font-medium text-gray-100 truncate">
                <span v-if="bucket.icon" class="mr-1">{{ bucket.icon }}</span>
                {{ bucket.name }}
              </p>
              <p class="text-xs text-gray-500">{{ Math.round(bucket.progress) }}%</p>
            </div>
            <div class="mt-2 h-1.5 rounded bg-gray-100 dark:bg-gray-800 overflow-hidden">
              <div class="h-full bg-primary-500" :style="{ width: `${bucket.progress}%` }" />
            </div>
            <p class="text-xs text-gray-500 mt-2">
              {{ formatMoney(bucket.currentAmount) }} / {{ formatMoney(bucket.targetAmount) }}
            </p>
          </div>
        </div>
      </BpPanelSection>
    </template>
  </div>
</template>
