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
  <div class="bp-page-shell bp-page-shell--wide space-y-6">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold">Household</h1>
        <p class="text-sm text-gray-500">{{ household?.name ?? 'Household overview' }}</p>
      </div>
      <UButton icon="i-heroicons-arrow-path" variant="outline" @click="refresh">Refresh</UButton>
    </div>

    <UCard v-if="pending">
      <p class="text-sm text-gray-500">Loading household summary...</p>
    </UCard>

    <UCard v-else-if="!hasPartner">
      <div class="space-y-2">
        <h2 class="text-lg font-semibold">No partner linked yet</h2>
        <p class="text-sm text-gray-500">
          Invite a partner from Settings to unlock shared accounts, split defaults, and combined household insights.
        </p>
        <NuxtLink to="/settings" class="text-sm text-primary-600 dark:text-primary-400 hover:underline">
          Go to Household Settings →
        </NuxtLink>
      </div>
    </UCard>

    <template v-else-if="summary">
      <UCard>
        <h2 class="text-lg font-semibold mb-2">Combined Pulse</h2>
        <p class="text-3xl font-bold">{{ formatMoney(summary.combinedPulse) }}</p>
        <p class="text-sm text-gray-500 mt-1">Together you can safely spend this amount right now.</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
          <div
            v-for="member in summary.members"
            :key="member.id"
            class="rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2"
          >
            <p class="text-sm text-gray-500">{{ member.name }}</p>
            <p class="text-lg font-semibold">{{ formatMoney(member.personalPulse) }}</p>
          </div>
        </div>
      </UCard>

      <UCard>
        <h2 class="text-lg font-semibold mb-3">Shared Expenses This Month</h2>
        <p class="text-sm text-gray-600 dark:text-gray-300 mb-3">
          Total: <strong>{{ formatMoney(summary.sharedExpensesThisMonth.total) }}</strong>
        </p>
        <div class="space-y-2">
          <div
            v-for="member in summary.sharedExpensesThisMonth.byMember"
            :key="member.userId"
            class="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2"
          >
            <span class="text-sm">{{ member.name }}</span>
            <span class="font-medium">{{ formatMoney(member.amount) }}</span>
          </div>
        </div>
        <p class="text-xs text-gray-500 mt-3">{{ differenceText }}</p>
      </UCard>

      <UCard>
        <h2 class="text-lg font-semibold mb-3">Shared Budget Status</h2>
        <p class="text-sm text-gray-600 dark:text-gray-300">
          {{ formatMoney(summary.sharedBudgetStatus.totalSpent) }}
          of
          {{ formatMoney(summary.sharedBudgetStatus.totalBudgeted) }}
          used ({{ Math.round(summary.sharedBudgetStatus.percentUsed) }}%).
        </p>
      </UCard>

      <UCard>
        <h2 class="text-lg font-semibold mb-3">Shared Accounts</h2>
        <div v-if="summary.sharedAccounts.length === 0" class="text-sm text-gray-500 space-y-2">
          <p>No shared accounts yet.</p>
          <NuxtLink to="/settings" class="text-primary-600 dark:text-primary-400 hover:underline">
            Share accounts in Settings →
          </NuxtLink>
        </div>
        <div v-else class="space-y-2">
          <div
            v-for="account in summary.sharedAccounts"
            :key="account.id"
            class="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2"
          >
            <div>
              <p class="text-sm font-medium">{{ account.name }}</p>
              <p class="text-xs text-gray-500">
                {{ account.ownerName ?? 'Unknown owner' }} · {{ account.visibility === 'balance_only' ? 'Balance only' : 'Shared' }}
              </p>
            </div>
            <p class="font-medium">{{ formatMoney(account.balance) }}</p>
          </div>
        </div>
      </UCard>

      <UCard>
        <h2 class="text-lg font-semibold mb-3">Shared Savings Goals</h2>
        <div v-if="summary.sharedSavingsGoals.length === 0" class="text-sm text-gray-500">
          No shared savings goals yet.
        </div>
        <div v-else class="space-y-3">
          <div
            v-for="bucket in summary.sharedSavingsGoals"
            :key="bucket.id"
            class="rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-3"
          >
            <div class="flex items-center justify-between gap-3">
              <p class="text-sm font-medium truncate">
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
      </UCard>
    </template>
  </div>
</template>
