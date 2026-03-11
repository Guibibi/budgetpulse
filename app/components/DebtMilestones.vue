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
  <div class="bp-surface-panel bp-accent-rail p-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-base font-semibold text-gray-100">Payoff Milestones</h2>
      <p class="text-sm text-gray-300">
        {{ Math.round(paidOffPercent) }}% paid off
      </p>
    </div>

    <div class="mt-2.5 h-2 overflow-hidden rounded-full bg-gray-800">
      <div
        class="h-full bg-emerald-500 transition-all duration-500"
        :style="{ width: `${paidOffPercent}%` }"
      />
    </div>

    <div class="mt-3 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="milestone in milestones"
        :key="milestone.threshold"
        class="rounded-md border px-2.5 py-1.5 text-sm"
        :class="milestone.achieved
          ? 'border-emerald-800/70 bg-emerald-950/25'
          : 'border-gray-700/80 bg-gray-900/55'"
      >
        <p class="font-medium text-gray-100">
          {{ milestone.threshold }}% paid off
          <span v-if="milestone.achieved">✓</span>
        </p>
        <p v-if="!milestone.achieved" class="mt-1 text-xs text-gray-500">
          {{ formatCurrency(milestone.remainingDebtToHit) }} to go
        </p>
      </div>
    </div>

    <p v-if="nextMilestone" class="mt-3 text-sm text-gray-300">
      {{ nextMilestone.threshold }}% paid off
      <template v-if="monthsToNextMilestone != null"> — ~{{ monthsToNextMilestone }} month{{ monthsToNextMilestone === 1 ? '' : 's' }} away</template>
    </p>
    <p v-else class="mt-3 text-sm font-medium text-emerald-300">
      100% paid off. Debt-free.
    </p>
  </div>
</template>
