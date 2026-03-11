<script setup lang="ts">
const props = defineProps<{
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
  budgetStatus?: {
    totalBudgeted: number
    totalSpent: number
    percentUsed: number
  }
  loading?: boolean
}>()

const showBreakdown = ref(false)

const color = computed(() => {
  if (props.pulse >= 500) return 'green'
  if (props.pulse >= 100) return 'yellow'
  return 'red'
})

const colorClasses = computed(() => ({
  green: 'text-emerald-600 dark:text-emerald-400',
  yellow: 'text-amber-500 dark:text-amber-400',
  red: 'text-red-600 dark:text-red-400',
}[color.value]))

const ringClasses = computed(() => ({
  green: 'ring-emerald-200 dark:ring-emerald-800',
  yellow: 'ring-amber-200 dark:ring-amber-800',
  red: 'ring-red-200 dark:ring-red-800',
}[color.value]))

const bgClasses = computed(() => ({
  green: 'bg-emerald-50 dark:bg-emerald-950/30',
  yellow: 'bg-amber-50 dark:bg-amber-950/30',
  red: 'bg-red-50 dark:bg-red-950/30',
}[color.value]))

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value)
}
</script>

<template>
  <div
    class="flex flex-col items-center cursor-pointer select-none"
    @click="showBreakdown = !showBreakdown"
  >
    <!-- Pulse circle -->
    <div
      class="relative flex flex-col items-center justify-center w-56 h-56 rounded-full ring-8 transition-all duration-300"
      :class="[ringClasses, bgClasses]"
    >
      <p v-if="loading" class="text-4xl font-bold text-gray-300 dark:text-gray-700 animate-pulse">
        $—
      </p>
      <template v-else>
        <p class="text-xs font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-1">
          You can spend
        </p>
        <p class="text-4xl font-black leading-none transition-colors" :class="colorClasses">
          {{ formatMoney(pulse) }}
        </p>
        <p class="text-xs font-medium text-gray-400 dark:text-gray-500 mt-2">
          right now
        </p>
      </template>
    </div>

    <!-- Expand hint -->
    <p class="mt-3 text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1">
      <UIcon :name="showBreakdown ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="w-3 h-3" />
      {{ showBreakdown ? 'Hide details' : 'See details' }}
    </p>

    <!-- Breakdown -->
    <Transition
      enter-active-class="transition-all duration-300 ease-out"
      enter-from-class="opacity-0 -translate-y-2"
      enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition-all duration-200 ease-in"
      leave-from-class="opacity-100 translate-y-0"
      leave-to-class="opacity-0 -translate-y-2"
    >
      <div v-if="showBreakdown && !loading" class="mt-4 w-full max-w-xs">
        <div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
          <div class="divide-y divide-gray-100 dark:divide-gray-800">
            <div class="flex justify-between items-center px-4 py-3">
              <span class="text-sm text-gray-600 dark:text-gray-400">Checking balance</span>
              <span class="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                +{{ formatMoney(breakdown.checkingBalance) }}
              </span>
            </div>
            <div v-if="breakdown.upcomingBills > 0" class="flex justify-between items-center px-4 py-3">
              <span class="text-sm text-gray-600 dark:text-gray-400">Upcoming bills (14 days)</span>
              <span class="text-sm font-semibold text-red-500">-{{ formatMoney(breakdown.upcomingBills) }}</span>
            </div>
            <div v-if="breakdown.minDebtPayments > 0" class="flex justify-between items-center px-4 py-3 gap-3">
              <div class="min-w-0">
                <span class="text-sm text-gray-600 dark:text-gray-400">Minimum debt payments</span>
                <NuxtLink
                  v-if="breakdown.debtCardCount > 0"
                  to="/debt"
                  class="block text-xs text-primary-600 dark:text-primary-400 hover:underline"
                >
                  across {{ breakdown.debtCardCount }} card{{ breakdown.debtCardCount === 1 ? '' : 's' }}
                </NuxtLink>
              </div>
              <span class="text-sm font-semibold text-red-500">-{{ formatMoney(breakdown.minDebtPayments) }}</span>
            </div>
            <div v-if="breakdown.savingsContributions > 0" class="flex justify-between items-center px-4 py-3 gap-3">
              <div class="min-w-0">
                <span class="text-sm text-gray-600 dark:text-gray-400">Savings goals</span>
                <NuxtLink
                  v-if="breakdown.savingsBucketCount > 0"
                  to="/savings"
                  class="block text-xs text-primary-600 dark:text-primary-400 hover:underline"
                >
                  across {{ breakdown.savingsBucketCount }} goal{{ breakdown.savingsBucketCount === 1 ? '' : 's' }}
                </NuxtLink>
              </div>
              <span class="text-sm font-semibold text-amber-600 dark:text-amber-400">-{{ formatMoney(breakdown.savingsContributions) }}</span>
            </div>
            <div v-if="breakdown.pendingTransactions > 0" class="flex justify-between items-center px-4 py-3">
              <span class="text-sm text-gray-600 dark:text-gray-400">Pending transactions</span>
              <span class="text-sm font-semibold text-orange-500">-{{ formatMoney(breakdown.pendingTransactions) }}</span>
            </div>
            <div v-if="budgetStatus && budgetStatus.totalBudgeted > 0" class="flex justify-between items-center px-4 py-3">
              <span class="text-sm text-gray-600 dark:text-gray-400">
                Monthly budget status
              </span>
              <span class="text-sm font-semibold text-amber-700 dark:text-amber-400">
                {{ Math.round(budgetStatus.percentUsed) }}% used
                ({{ formatMoney(budgetStatus.totalSpent) }} / {{ formatMoney(budgetStatus.totalBudgeted) }})
              </span>
            </div>
            <div class="flex justify-between items-center px-4 py-3 bg-gray-50 dark:bg-gray-800/50">
              <span class="text-sm font-bold text-gray-900 dark:text-white">Your Pulse</span>
              <span class="text-sm font-black" :class="colorClasses">{{ formatMoney(pulse) }}</span>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>
