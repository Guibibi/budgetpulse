<script setup lang="ts">
interface SavingsBucket {
  id: string
  name: string
  icon: string | null
  color: string | null
  targetAmount: number
  currentAmount: number
  monthlyContribution: number
  targetDate: string | null
  priority: number
  status: 'active' | 'paused' | 'completed'
  progress: number
  eta: string | null
  completedAt?: string | null
}

const { bucket } = defineProps<{
  bucket: SavingsBucket
}>()

const emit = defineEmits<{
  (e: 'open'): void
}>()

const progressWidth = computed(() => `${Math.min(100, Math.max(0, bucket.progress))}%`)

const progressColor = computed(() => bucket.color || '#f59e0b')

const etaDate = computed(() => {
  if (!bucket.eta) return null
  const date = new Date(bucket.eta)
  return Number.isNaN(date.getTime()) ? null : date
})

const targetDate = computed(() => {
  if (!bucket.targetDate) return null
  const date = new Date(bucket.targetDate)
  return Number.isNaN(date.getTime()) ? null : date
})

const pace = computed(() => {
  if (bucket.status === 'completed') {
    return { label: 'Completed', classes: 'text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500' }
  }

  if (bucket.status === 'paused' || bucket.monthlyContribution <= 0) {
    return { label: 'Stalled', classes: 'text-red-600 dark:text-red-400', dot: 'bg-red-500' }
  }

  if (targetDate.value && etaDate.value && etaDate.value.getTime() > targetDate.value.getTime()) {
    return { label: 'Behind', classes: 'text-amber-600 dark:text-amber-400', dot: 'bg-amber-500' }
  }

  return { label: 'On track', classes: 'text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500' }
})

const etaLabel = computed(() => {
  if (!etaDate.value) return null
  return etaDate.value.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
})

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value)
}
</script>

<template>
  <button
    type="button"
    class="w-full text-left rounded-xl border p-4 bg-white dark:bg-gray-900 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(217,119,6,0.18)]"
    :class="bucket.status === 'completed'
      ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/20'
      : 'border-gray-200 dark:border-gray-800 hover:border-amber-300 dark:hover:border-amber-800'"
    @click="emit('open')"
  >
    <div class="flex items-center justify-between gap-2">
      <p class="text-base font-semibold text-gray-900 dark:text-white truncate">
        <span class="mr-2">{{ bucket.icon || '🎯' }}</span>{{ bucket.name }}
      </p>
      <span class="text-sm font-semibold text-gray-600 dark:text-gray-300">{{ Math.round(bucket.progress) }}%</span>
    </div>

    <div class="mt-3 h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
      <div class="h-full transition-all duration-500" :style="{ width: progressWidth, backgroundColor: progressColor }" />
    </div>

    <p class="mt-3 text-sm font-medium text-gray-700 dark:text-gray-200">
      {{ formatMoney(bucket.currentAmount) }} / {{ formatMoney(bucket.targetAmount) }}
    </p>

    <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
      {{ formatMoney(bucket.monthlyContribution) }}/mo
      <template v-if="etaLabel"> • ETA {{ etaLabel }}</template>
      <template v-else-if="bucket.status === 'completed'"> • Goal reached</template>
    </p>

    <p class="mt-2 text-xs font-medium flex items-center gap-1" :class="pace.classes">
      <span class="inline-block h-2 w-2 rounded-full" :class="pace.dot" />
      {{ pace.label }}
    </p>
  </button>
</template>
