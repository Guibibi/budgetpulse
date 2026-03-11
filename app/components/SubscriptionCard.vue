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
    return { label: 'Flagged', classes: 'bg-amber-950/45 text-amber-300' }
  }

  if (subscription.status === 'stale') {
    return { label: 'Stale', classes: 'bg-red-950/40 text-red-300' }
  }

  if (subscription.status === 'cancelled') {
    return { label: 'Cancelled', classes: 'bg-gray-800 text-gray-300' }
  }

  return { label: 'Active', classes: 'bg-emerald-950/35 text-emerald-300' }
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
    class="bp-soft-card w-full text-left !p-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(217,119,6,0.16)]"
    :class="[
      selected
        ? 'border-amber-500/80'
        : 'hover:border-amber-600/70',
      subscription.status === 'stale' ? 'bg-red-950/12' : '',
    ]"
    @click="emit('click')"
  >
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <p class="truncate text-[0.92rem] font-semibold text-gray-100">{{ subscription.name }}</p>
        <p class="mt-0.5 text-[0.79rem] text-gray-300">
          {{ frequencyLabel }}
          <span class="font-semibold text-gray-100">• {{ formatMoney(subscription.amount) }}</span>
          per cycle
        </p>
      </div>

      <div class="text-right shrink-0">
        <p class="text-[0.67rem] uppercase tracking-wide text-gray-500">Annual</p>
        <p class="text-[0.78rem] font-semibold text-amber-300">{{ formatMoney(subscription.annualCost) }}</p>
      </div>
    </div>

    <p class="mt-1.5 text-[0.69rem] text-gray-500">
      Charges to {{ subscription.accountName ?? 'Unlinked account' }}
    </p>

    <p class="mt-0.5 text-[0.69rem] text-gray-500">
      Last seen: {{ formatDate(subscription.lastSeen) }}
    </p>

    <div class="mt-2 flex items-center justify-between gap-2">
      <span class="inline-flex items-center rounded-full px-1.5 py-0.5 text-[0.64rem] font-semibold uppercase tracking-[0.08em]" :class="statusMeta.classes">
        {{ statusMeta.label }}
      </span>

      <div class="flex items-center gap-1">
        <UButton
          size="xs"
          variant="ghost"
          color="neutral"
          :icon="subscription.status === 'flagged' ? 'i-heroicons-flag-solid' : 'i-heroicons-flag'"
          @click.stop="emit('flag')"
        >
          {{ subscription.status === 'flagged' ? 'Unflag' : 'Flag' }}
        </UButton>

        <UButton
          size="xs"
          variant="ghost"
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
