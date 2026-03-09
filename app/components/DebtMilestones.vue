<script setup lang="ts">
const { totalDebt, highestEverDebt, monthlyPrincipalPace = 0 } = defineProps<{
  totalDebt: number
  highestEverDebt: number
  monthlyPrincipalPace?: number
}>()

const milestoneThresholds = [10, 25, 50, 75, 90, 100]

const baselineDebt = computed(() => Math.max(highestEverDebt, totalDebt, 0))
const paidOffPercent = computed(() => {
  if (baselineDebt.value <= 0) return 100
  const paid = baselineDebt.value - Math.max(0, totalDebt)
  return Math.min(100, Math.max(0, (paid / baselineDebt.value) * 100))
})

const milestones = computed(() =>
  milestoneThresholds.map((threshold) => {
    const targetDebt = baselineDebt.value * (1 - threshold / 100)
    return {
      threshold,
      achieved: paidOffPercent.value >= threshold,
      remainingDebtToHit: Math.max(0, totalDebt - targetDebt),
    }
  }),
)

const nextMilestone = computed(() => milestones.value.find(milestone => !milestone.achieved) ?? null)

const monthsToNextMilestone = computed(() => {
  if (!nextMilestone.value || monthlyPrincipalPace <= 0) return null
  return Math.ceil(nextMilestone.value.remainingDebtToHit / monthlyPrincipalPace)
})

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value)
}
</script>

<template>
  <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Payoff Milestones</h2>
      <p class="text-sm text-gray-600 dark:text-gray-300">
        {{ Math.round(paidOffPercent) }}% paid off
      </p>
    </div>

    <div class="mt-3 h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
      <div
        class="h-full bg-emerald-500 transition-all duration-500"
        :style="{ width: `${paidOffPercent}%` }"
      />
    </div>

    <div class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="milestone in milestones"
        :key="milestone.threshold"
        class="rounded-lg border px-3 py-2 text-sm"
        :class="milestone.achieved
          ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/25'
          : 'border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/60'"
      >
        <p class="font-medium text-gray-900 dark:text-white">
          {{ milestone.threshold }}% paid off
          <span v-if="milestone.achieved">✓</span>
        </p>
        <p v-if="!milestone.achieved" class="text-xs text-gray-600 dark:text-gray-400 mt-1">
          {{ formatCurrency(milestone.remainingDebtToHit) }} to go
        </p>
      </div>
    </div>

    <p v-if="nextMilestone" class="mt-4 text-sm text-gray-600 dark:text-gray-300">
      {{ nextMilestone.threshold }}% paid off
      <template v-if="monthsToNextMilestone != null"> — ~{{ monthsToNextMilestone }} month{{ monthsToNextMilestone === 1 ? '' : 's' }} away</template>
    </p>
    <p v-else class="mt-4 text-sm font-medium text-emerald-600 dark:text-emerald-400">
      100% paid off. Debt-free.
    </p>
  </div>
</template>
