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
    class="bp-soft-card w-full text-left !p-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(217,119,6,0.18)]"
    :class="bucket.status === 'completed'
      ? 'border-emerald-800/70 bg-emerald-950/20'
      : 'hover:border-amber-600/70'"
    @click="emit('open')"
  >
    <div class="flex items-center justify-between gap-2">
      <p class="truncate text-[0.92rem] font-semibold text-gray-100">
        <span class="mr-2">{{ bucket.icon || '🎯' }}</span>{{ bucket.name }}
      </p>
      <span class="text-[0.78rem] font-semibold text-gray-300">{{ Math.round(bucket.progress) }}%</span>
    </div>

    <div class="mt-2 h-2 overflow-hidden rounded-full bg-gray-800">
      <div class="h-full transition-all duration-500" :style="{ width: progressWidth, backgroundColor: progressColor }" />
    </div>

    <p class="mt-2 text-[0.82rem] font-medium text-gray-200">
      {{ formatMoney(bucket.currentAmount) }} / {{ formatMoney(bucket.targetAmount) }}
    </p>

    <p class="mt-0.5 text-[0.69rem] text-gray-500">
      {{ formatMoney(bucket.monthlyContribution) }}/mo
      <template v-if="etaLabel"> • ETA {{ etaLabel }}</template>
      <template v-else-if="bucket.status === 'completed'"> • Goal reached</template>
    </p>

    <p class="mt-1 text-[0.69rem] font-medium flex items-center gap-1" :class="pace.classes">
      <span class="inline-block h-2 w-2 rounded-full" :class="pace.dot" />
      {{ pace.label }}
    </p>
  </button>
</template>
