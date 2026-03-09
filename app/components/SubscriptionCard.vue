<script setup lang="ts">
interface SubscriptionResponse {
  id: string
  name: string
  amount: number
  frequency: 'monthly' | 'yearly' | 'weekly'
  annualCost: number
  categoryId: string | null
  categoryName: string | null
  accountId: string | null
  accountName: string | null
  nextBilling: string | null
  lastSeen: string | null
  status: 'active' | 'cancelled' | 'flagged' | 'stale'
  autoDetected: boolean
  notes: string | null
  createdAt: string
}

const { subscription, selected = false } = defineProps<{
  subscription: SubscriptionResponse
  selected?: boolean
}>()

const emit = defineEmits<{
  (e: 'click'): void
  (e: 'flag'): void
  (e: 'cancel'): void
}>()

const statusMeta = computed(() => {
  if (subscription.status === 'flagged') {
    return { label: 'Flagged', classes: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' }
  }

  if (subscription.status === 'stale') {
    return { label: 'Stale', classes: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' }
  }

  if (subscription.status === 'cancelled') {
    return { label: 'Cancelled', classes: 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-300' }
  }

  return { label: 'Active', classes: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' }
})

const frequencyLabel = computed(() => {
  if (subscription.frequency === 'weekly') return 'Weekly'
  if (subscription.frequency === 'yearly') return 'Yearly'
  return 'Monthly'
})

function formatMoney(value: number, digits = 2) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

function formatDate(value: string | null) {
  if (!value) return '—'
  const safeValue = value.includes('T') ? value : `${value}T00:00:00`
  const date = new Date(safeValue)
  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}
</script>

<template>
  <button
    type="button"
    class="w-full rounded-xl border bg-white dark:bg-gray-900 text-left p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(217,119,6,0.16)]"
    :class="[
      selected
        ? 'border-amber-400 dark:border-amber-700'
        : 'border-gray-200 dark:border-gray-800 hover:border-amber-300 dark:hover:border-amber-800',
      subscription.status === 'stale' ? 'bg-red-50/40 dark:bg-red-950/10' : '',
    ]"
    @click="emit('click')"
  >
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <p class="text-base font-semibold text-gray-900 dark:text-white truncate">{{ subscription.name }}</p>
        <p class="mt-0.5 text-sm text-gray-600 dark:text-gray-300">
          {{ frequencyLabel }}
          <span class="font-semibold text-gray-900 dark:text-white">• {{ formatMoney(subscription.amount) }}</span>
          per cycle
        </p>
      </div>

      <div class="text-right shrink-0">
        <p class="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">Annual</p>
        <p class="text-sm font-semibold text-amber-700 dark:text-amber-300">{{ formatMoney(subscription.annualCost) }}</p>
      </div>
    </div>

    <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
      Charges to {{ subscription.accountName ?? 'Unlinked account' }}
    </p>

    <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
      Last seen: {{ formatDate(subscription.lastSeen) }}
    </p>

    <div class="mt-3 flex items-center justify-between gap-2">
      <span class="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium" :class="statusMeta.classes">
        {{ statusMeta.label }}
      </span>

      <div class="flex items-center gap-1">
        <UButton
          size="xs"
          variant="outline"
          color="neutral"
          :icon="subscription.status === 'flagged' ? 'i-heroicons-flag-solid' : 'i-heroicons-flag'"
          @click.stop="emit('flag')"
        >
          {{ subscription.status === 'flagged' ? 'Unflag' : 'Flag' }}
        </UButton>

        <UButton
          size="xs"
          variant="outline"
          color="neutral"
          icon="i-heroicons-no-symbol"
          @click.stop="emit('cancel')"
        >
          {{ subscription.status === 'cancelled' ? 'Reactivate' : 'Cancel' }}
        </UButton>
      </div>
    </div>
  </button>
</template>
