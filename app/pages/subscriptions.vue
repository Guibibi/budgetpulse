<script setup lang="ts">
import { buildGroupedLeafCategoryItems } from '../utils/categories'

definePageMeta({ middleware: 'auth', layout: 'default' })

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

interface AccountOption {
  id: string
  name: string
  type: string
}

interface CategoryOption {
  id: string
  name: string
  parentId?: string | null
  isAssignable?: boolean
}

interface SyncStatusResponse {
  connected: boolean
  lastSyncedAt?: string | null
  syncStatus?: string
  errorMessage?: string | null
}

interface DetectionSuggestion {
  merchantName: string
  amount: number
  frequency: 'monthly' | 'yearly' | 'weekly'
  confidence: number
  lastSeen: string
  occurrences: number
  accountId: string
  accountName: string
}

const toast = useToast()
const NO_ACCOUNT_VALUE = '__no_account__'
const NO_CATEGORY_VALUE = '__no_category__'

const loading = ref(true)
const errorMessage = ref('')
const subscriptions = ref<SubscriptionResponse[]>([])

const createOpen = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = ref({
  name: '',
  amount: 9.99,
  frequency: 'monthly' as 'monthly' | 'yearly' | 'weekly',
  accountId: NO_ACCOUNT_VALUE,
  categoryId: NO_CATEGORY_VALUE,
  nextBilling: '',
  notes: '',
})

const detailOpen = ref(false)
const selectedSubscriptionId = ref<string | null>(null)
const savingDetail = ref(false)
const deleting = ref(false)
const detailError = ref('')
const detailForm = ref({
  name: '',
  amount: 0,
  frequency: 'monthly' as 'monthly' | 'yearly' | 'weekly',
  accountId: NO_ACCOUNT_VALUE,
  categoryId: NO_CATEGORY_VALUE,
  nextBilling: '',
  status: 'active' as 'active' | 'cancelled' | 'flagged' | 'stale',
  notes: '',
})

const selectedIds = ref<string[]>([])
const cancellingSelected = ref(false)

const scanning = ref(false)
const detectionError = ref('')
const detectionSuggestions = ref<DetectionSuggestion[]>([])
const dismissedSuggestionKeys = ref<string[]>([])
const confirmingSuggestionKeys = ref<string[]>([])

const attentionExpanded = ref(true)
const cancelledExpanded = ref(false)

const { data: accountsData } = useFetch<AccountOption[]>('/api/accounts')
const { data: categoriesData } = useFetch<CategoryOption[]>('/api/categories')
const { data: syncStatus } = useFetch<SyncStatusResponse>('/api/sync/status')

const selectedSubscription = computed(() =>
  subscriptions.value.find(sub => sub.id === selectedSubscriptionId.value) ?? null,
)

const activeSubscriptions = computed(() =>
  subscriptions.value
    .filter(sub => sub.status === 'active')
    .sort((a, b) => b.annualCost - a.annualCost || a.name.localeCompare(b.name)),
)

const attentionSubscriptions = computed(() =>
  subscriptions.value
    .filter(sub => sub.status === 'flagged' || sub.status === 'stale')
    .sort((a, b) => b.annualCost - a.annualCost || a.name.localeCompare(b.name)),
)

const cancelledSubscriptions = computed(() =>
  subscriptions.value
    .filter(sub => sub.status === 'cancelled')
    .sort((a, b) => b.annualCost - a.annualCost || a.name.localeCompare(b.name)),
)

const hasSubscriptions = computed(() => subscriptions.value.length > 0)
const hasSyncConnection = computed(() => Boolean(syncStatus.value?.connected))

const totalAnnual = computed(() =>
  activeSubscriptions.value.reduce((sum, sub) => sum + sub.annualCost, 0),
)

const totalMonthly = computed(() => totalAnnual.value / 12)

const attentionCount = computed(() => attentionSubscriptions.value.length)

const selectedActiveSubscriptions = computed(() => {
  const selection = new Set(selectedIds.value)
  return activeSubscriptions.value.filter(sub => selection.has(sub.id))
})

const selectedCancelAnnual = computed(() =>
  selectedActiveSubscriptions.value.reduce((sum, sub) => sum + sub.annualCost, 0),
)

const selectedCancelMonthly = computed(() => selectedCancelAnnual.value / 12)

const hasWhatIfSelection = computed(() => selectedActiveSubscriptions.value.length > 0)

const visibleSuggestions = computed(() => {
  const dismissed = new Set(dismissedSuggestionKeys.value)
  return detectionSuggestions.value.filter(suggestion => !dismissed.has(suggestionKey(suggestion)))
})

const accountOptions = computed(() => [
  { label: 'Unlinked account', value: NO_ACCOUNT_VALUE },
  ...((accountsData.value ?? []).map(account => ({
    label: account.name,
    value: account.id,
  }))),
])

const categoryOptions = computed(() => [
  ...buildGroupedLeafCategoryItems(categoriesData.value ?? [], {
    emptyOption: { label: 'No category', value: NO_CATEGORY_VALUE },
  }),
])

const frequencyOptions = [
  { label: 'Monthly', value: 'monthly' },
  { label: 'Weekly', value: 'weekly' },
  { label: 'Yearly', value: 'yearly' },
]

const statusOptions = [
  { label: 'Active', value: 'active' },
  { label: 'Flagged', value: 'flagged' },
  { label: 'Stale', value: 'stale' },
  { label: 'Cancelled', value: 'cancelled' },
]

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function formatDate(dateValue: string) {
  const safeValue = dateValue.includes('T') ? dateValue : `${dateValue}T00:00:00`
  const date = new Date(safeValue)
  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function resetCreateForm() {
  createForm.value = {
    name: '',
    amount: 9.99,
    frequency: 'monthly',
    accountId: NO_ACCOUNT_VALUE,
    categoryId: NO_CATEGORY_VALUE,
    nextBilling: '',
    notes: '',
  }
}

function openCreateModal() {
  createError.value = ''
  resetCreateForm()
  createOpen.value = true
}

function suggestionKey(suggestion: DetectionSuggestion) {
  return `${suggestion.merchantName}::${suggestion.accountId}::${suggestion.frequency}::${suggestion.amount}`
}

function isSuggestionConfirming(suggestion: DetectionSuggestion) {
  return confirmingSuggestionKeys.value.includes(suggestionKey(suggestion))
}

function addConfirmingSuggestion(suggestion: DetectionSuggestion) {
  const key = suggestionKey(suggestion)
  if (!confirmingSuggestionKeys.value.includes(key)) {
    confirmingSuggestionKeys.value = [...confirmingSuggestionKeys.value, key]
  }
}

function removeConfirmingSuggestion(suggestion: DetectionSuggestion) {
  const key = suggestionKey(suggestion)
  confirmingSuggestionKeys.value = confirmingSuggestionKeys.value.filter(item => item !== key)
}

function clearSelection() {
  selectedIds.value = []
}

function isSelected(id: string) {
  return selectedIds.value.includes(id)
}

function updateSelection(id: string, checked: boolean | 'indeterminate') {
  const nextChecked = checked === true
  const next = new Set(selectedIds.value)
  if (nextChecked) {
    next.add(id)
  } else {
    next.delete(id)
  }
  selectedIds.value = [...next]
}

function openDetail(subscription: SubscriptionResponse) {
  selectedSubscriptionId.value = subscription.id
  detailError.value = ''
  detailForm.value = {
    name: subscription.name,
    amount: subscription.amount,
    frequency: subscription.frequency,
    accountId: subscription.accountId ?? NO_ACCOUNT_VALUE,
    categoryId: subscription.categoryId ?? NO_CATEGORY_VALUE,
    nextBilling: subscription.nextBilling ?? '',
    status: subscription.status,
    notes: subscription.notes ?? '',
  }
  detailOpen.value = true
}

async function loadSubscriptions() {
  loading.value = true
  errorMessage.value = ''

  try {
    subscriptions.value = await $fetch<SubscriptionResponse[]>('/api/subscriptions')

    const activeIds = new Set(subscriptions.value.filter(sub => sub.status === 'active').map(sub => sub.id))
    selectedIds.value = selectedIds.value.filter(id => activeIds.has(id))

    if (selectedSubscriptionId.value) {
      const refreshed = subscriptions.value.find(sub => sub.id === selectedSubscriptionId.value)
      if (refreshed) {
        detailForm.value = {
          name: refreshed.name,
          amount: refreshed.amount,
          frequency: refreshed.frequency,
          accountId: refreshed.accountId ?? NO_ACCOUNT_VALUE,
          categoryId: refreshed.categoryId ?? NO_CATEGORY_VALUE,
          nextBilling: refreshed.nextBilling ?? '',
          status: refreshed.status,
          notes: refreshed.notes ?? '',
        }
      }
    }
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    errorMessage.value = e?.data?.statusMessage ?? 'Failed to load subscriptions.'
    subscriptions.value = []
  } finally {
    loading.value = false
  }
}

async function createSubscription() {
  if (!createForm.value.name.trim()) {
    createError.value = 'Subscription name is required.'
    return
  }

  if (!Number.isFinite(createForm.value.amount) || createForm.value.amount <= 0) {
    createError.value = 'Amount must be greater than 0.'
    return
  }

  creating.value = true
  createError.value = ''

  try {
    await $fetch<SubscriptionResponse>('/api/subscriptions', {
      method: 'POST',
      body: {
        name: createForm.value.name,
        amount: createForm.value.amount,
        frequency: createForm.value.frequency,
        accountId: createForm.value.accountId === NO_ACCOUNT_VALUE ? undefined : createForm.value.accountId,
        categoryId: createForm.value.categoryId === NO_CATEGORY_VALUE ? undefined : createForm.value.categoryId,
        nextBilling: createForm.value.nextBilling || undefined,
        notes: createForm.value.notes || undefined,
      },
    })

    createOpen.value = false
    resetCreateForm()
    await loadSubscriptions()
    toast.add({ title: 'Subscription added' })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    createError.value = e?.data?.statusMessage ?? 'Failed to create subscription.'
  } finally {
    creating.value = false
  }
}

async function updateSubscription(id: string, payload: Record<string, unknown>) {
  await $fetch<SubscriptionResponse>(`/api/subscriptions/${id}`, {
    method: 'PUT',
    body: payload,
  })
  await loadSubscriptions()
}

async function saveDetail() {
  if (!selectedSubscriptionId.value) return

  if (!detailForm.value.name.trim()) {
    detailError.value = 'Subscription name is required.'
    return
  }

  if (!Number.isFinite(detailForm.value.amount) || detailForm.value.amount <= 0) {
    detailError.value = 'Amount must be greater than 0.'
    return
  }

  savingDetail.value = true
  detailError.value = ''

  try {
    await updateSubscription(selectedSubscriptionId.value, {
      name: detailForm.value.name,
      amount: detailForm.value.amount,
      frequency: detailForm.value.frequency,
      accountId: detailForm.value.accountId === NO_ACCOUNT_VALUE ? null : detailForm.value.accountId,
      categoryId: detailForm.value.categoryId === NO_CATEGORY_VALUE ? null : detailForm.value.categoryId,
      nextBilling: detailForm.value.nextBilling || null,
      status: detailForm.value.status,
      notes: detailForm.value.notes || null,
    })

    detailOpen.value = false
    toast.add({ title: 'Subscription updated' })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    detailError.value = e?.data?.statusMessage ?? 'Failed to update subscription.'
  } finally {
    savingDetail.value = false
  }
}

async function deleteSelectedSubscription() {
  if (!selectedSubscriptionId.value) return

  if (!confirm('Delete this subscription permanently?')) {
    return
  }

  deleting.value = true
  detailError.value = ''

  try {
    await $fetch(`/api/subscriptions/${selectedSubscriptionId.value}`, {
      method: 'DELETE',
    })

    detailOpen.value = false
    selectedSubscriptionId.value = null
    await loadSubscriptions()
    toast.add({ title: 'Subscription deleted' })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    detailError.value = e?.data?.statusMessage ?? 'Failed to delete subscription.'
  } finally {
    deleting.value = false
  }
}

async function toggleFlag(subscription: SubscriptionResponse) {
  const nextStatus = subscription.status === 'flagged' ? 'active' : 'flagged'
  try {
    await updateSubscription(subscription.id, { status: nextStatus })
  } catch {
    toast.add({ title: 'Failed to update status', color: 'error' })
  }
}

async function toggleCancelled(subscription: SubscriptionResponse) {
  const nextStatus = subscription.status === 'cancelled' ? 'active' : 'cancelled'

  try {
    await updateSubscription(subscription.id, { status: nextStatus })
    if (nextStatus === 'cancelled') {
      selectedIds.value = selectedIds.value.filter(id => id !== subscription.id)
    }
  } catch {
    toast.add({ title: 'Failed to update status', color: 'error' })
  }
}

async function confirmSelectedCancellation() {
  if (selectedActiveSubscriptions.value.length === 0) return

  cancellingSelected.value = true

  try {
    await Promise.all(
      selectedActiveSubscriptions.value.map(subscription =>
        $fetch(`/api/subscriptions/${subscription.id}`, {
          method: 'PUT',
          body: { status: 'cancelled' },
        }),
      ),
    )

    clearSelection()
    await loadSubscriptions()
    toast.add({ title: 'Selected subscriptions cancelled' })
  } catch {
    toast.add({ title: 'Failed to cancel one or more subscriptions', color: 'error' })
  } finally {
    cancellingSelected.value = false
  }
}

async function scanForSuggestions() {
  scanning.value = true
  detectionError.value = ''

  try {
    const result = await $fetch<{ suggestions: DetectionSuggestion[] }>('/api/subscriptions/detect', {
      method: 'POST',
    })
    detectionSuggestions.value = result.suggestions
    dismissedSuggestionKeys.value = []
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    detectionError.value = e?.data?.statusMessage ?? 'Failed to scan transactions for subscriptions.'
    detectionSuggestions.value = []
  } finally {
    scanning.value = false
  }
}

function dismissSuggestion(suggestion: DetectionSuggestion) {
  const key = suggestionKey(suggestion)
  if (!dismissedSuggestionKeys.value.includes(key)) {
    dismissedSuggestionKeys.value = [...dismissedSuggestionKeys.value, key]
  }
}

async function confirmSuggestion(suggestion: DetectionSuggestion) {
  addConfirmingSuggestion(suggestion)

  try {
    await $fetch('/api/subscriptions/confirm', {
      method: 'POST',
      body: {
        merchantName: suggestion.merchantName,
        amount: suggestion.amount,
        frequency: suggestion.frequency,
        accountId: suggestion.accountId,
      },
    })

    dismissSuggestion(suggestion)
    await loadSubscriptions()
    toast.add({ title: `${suggestion.merchantName} added` })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    toast.add({
      title: e?.data?.statusMessage ?? `Failed to add ${suggestion.merchantName}`,
      color: 'error',
    })
  } finally {
    removeConfirmingSuggestion(suggestion)
  }
}

onMounted(() => {
  loadSubscriptions()
})
</script>

<template>
  <div class="max-w-6xl mx-auto space-y-6">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">Subscriptions</h1>
        <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">
          You spend
          <span class="font-semibold text-gray-900 dark:text-white">{{ formatMoney(totalMonthly) }}/mo</span>
          ({{ formatMoney(totalAnnual) }}/yr) on subscriptions.
        </p>
      </div>

      <div class="flex items-center gap-2">
        <UButton
          icon="i-heroicons-arrow-path"
          variant="outline"
          color="neutral"
          :loading="loading"
          @click="loadSubscriptions"
        >
          Refresh
        </UButton>
        <UButton icon="i-heroicons-plus" @click="openCreateModal">
          Add Subscription
        </UButton>
      </div>
    </div>

    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
        <p class="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">Active</p>
        <p class="mt-1 text-2xl font-semibold text-gray-900 dark:text-white">{{ activeSubscriptions.length }}</p>
      </div>
      <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
        <p class="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">Needs Attention</p>
        <p class="mt-1 text-2xl font-semibold text-amber-600 dark:text-amber-300">{{ attentionCount }}</p>
      </div>
      <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
        <p class="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">Cancelled</p>
        <p class="mt-1 text-2xl font-semibold text-gray-900 dark:text-white">{{ cancelledSubscriptions.length }}</p>
      </div>
    </div>

    <UAlert v-if="errorMessage" color="error" :description="errorMessage" />

    <div v-if="loading" class="space-y-3">
      <div v-for="i in 3" :key="i" class="h-28 rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
    </div>

    <template v-else>
      <div
        v-if="!hasSubscriptions"
        class="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 p-10 text-center"
      >
        <UIcon name="i-heroicons-arrow-path-rounded-square" class="w-12 h-12 mx-auto text-gray-300 dark:text-gray-700" />
        <h2 class="mt-3 text-lg font-semibold text-gray-900 dark:text-white">Track your recurring charges</h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Add subscriptions manually or scan your transactions to auto-detect them.
        </p>
        <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
          <UButton icon="i-heroicons-plus" @click="openCreateModal">Add Subscription</UButton>
          <UButton
            v-if="hasSyncConnection"
            variant="outline"
            color="neutral"
            icon="i-heroicons-magnifying-glass"
            :loading="scanning"
            @click="scanForSuggestions"
          >
            Scan Transactions
          </UButton>
        </div>
      </div>

      <section v-else>
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Active Subscriptions</h2>
          <p class="text-xs text-gray-500 dark:text-gray-400">Select cards to run "What If I Cancel"</p>
        </div>

        <div v-if="activeSubscriptions.length === 0" class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 text-sm text-gray-500 dark:text-gray-400">
          No active subscriptions.
        </div>

        <div v-else class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <div v-for="subscription in activeSubscriptions" :key="subscription.id" class="relative">
            <div class="absolute top-3 left-3 z-10 rounded-md bg-white/90 dark:bg-gray-900/90 px-1">
              <UCheckbox
                :model-value="isSelected(subscription.id)"
                color="warning"
                @update:model-value="updateSelection(subscription.id, $event)"
                @click.stop
              />
            </div>
            <SubscriptionCard
              class="!pl-12"
              :subscription="subscription"
              :selected="isSelected(subscription.id)"
              @click="openDetail(subscription)"
              @flag="toggleFlag(subscription)"
              @cancel="toggleCancelled(subscription)"
            />
          </div>
        </div>
      </section>

      <section class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
        <button
          class="w-full flex items-center justify-between"
          type="button"
          @click="attentionExpanded = !attentionExpanded"
        >
          <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Needs your attention</h2>
          <div class="flex items-center gap-2">
            <UBadge color="warning" variant="soft">{{ attentionCount }}</UBadge>
            <UIcon :name="attentionExpanded ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="w-5 h-5 text-gray-500" />
          </div>
        </button>

        <div v-if="attentionExpanded" class="mt-4 space-y-3">
          <p v-if="attentionSubscriptions.length === 0" class="text-sm text-gray-500 dark:text-gray-400">
            No flagged or stale subscriptions right now.
          </p>
          <div v-else class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <SubscriptionCard
              v-for="subscription in attentionSubscriptions"
              :key="subscription.id"
              :subscription="subscription"
              @click="openDetail(subscription)"
              @flag="toggleFlag(subscription)"
              @cancel="toggleCancelled(subscription)"
            />
          </div>
        </div>
      </section>

      <section class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
        <button
          class="w-full flex items-center justify-between"
          type="button"
          @click="cancelledExpanded = !cancelledExpanded"
        >
          <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Cancelled</h2>
          <div class="flex items-center gap-2">
            <UBadge color="neutral" variant="soft">{{ cancelledSubscriptions.length }}</UBadge>
            <UIcon :name="cancelledExpanded ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="w-5 h-5 text-gray-500" />
          </div>
        </button>

        <div v-if="cancelledExpanded" class="mt-4 space-y-3">
          <p class="text-xs text-gray-500 dark:text-gray-400">
            Cancelled subscriptions are watched for zombie charges after sync.
          </p>

          <p v-if="cancelledSubscriptions.length === 0" class="text-sm text-gray-500 dark:text-gray-400">
            No cancelled subscriptions yet.
          </p>

          <div v-else class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <SubscriptionCard
              v-for="subscription in cancelledSubscriptions"
              :key="subscription.id"
              :subscription="subscription"
              @click="openDetail(subscription)"
              @flag="toggleFlag(subscription)"
              @cancel="toggleCancelled(subscription)"
            />
          </div>
        </div>
      </section>

      <section
        v-if="hasSyncConnection"
        class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Auto-detection</h2>
            <p class="text-xs text-gray-500 dark:text-gray-400">Scan synced transactions to find recurring charges.</p>
          </div>

          <UButton
            icon="i-heroicons-magnifying-glass"
            variant="outline"
            color="neutral"
            :loading="scanning"
            @click="scanForSuggestions"
          >
            Scan for subscriptions
          </UButton>
        </div>

        <UAlert v-if="detectionError" class="mt-3" color="error" :description="detectionError" />

        <p v-if="!scanning && detectionSuggestions.length === 0 && !detectionError" class="mt-3 text-sm text-gray-500 dark:text-gray-400">
          No suggestions yet. Run a scan after syncing accounts.
        </p>

        <div v-if="visibleSuggestions.length > 0" class="mt-4 grid gap-3 md:grid-cols-2">
          <article
            v-for="suggestion in visibleSuggestions"
            :key="suggestionKey(suggestion)"
            class="rounded-lg border border-gray-200 dark:border-gray-800 p-3"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <p class="font-semibold text-gray-900 dark:text-white">{{ suggestion.merchantName }}</p>
                <p class="text-sm text-gray-600 dark:text-gray-300">
                  {{ formatMoney(suggestion.amount) }} {{ suggestion.frequency }} • {{ suggestion.occurrences }} hits
                </p>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  {{ suggestion.accountName }} • last seen {{ formatDate(suggestion.lastSeen) }}
                </p>
              </div>
              <UBadge :color="suggestion.confidence >= 0.8 ? 'success' : 'warning'" variant="soft">
                {{ Math.round(suggestion.confidence * 100) }}%
              </UBadge>
            </div>

            <div class="mt-3 flex items-center justify-end gap-2">
              <UButton size="xs" variant="outline" color="neutral" @click="dismissSuggestion(suggestion)">
                Dismiss
              </UButton>
              <UButton
                size="xs"
                icon="i-heroicons-plus"
                :loading="isSuggestionConfirming(suggestion)"
                @click="confirmSuggestion(suggestion)"
              >
                Add
              </UButton>
            </div>
          </article>
        </div>
      </section>
    </template>

    <div
      v-if="hasWhatIfSelection"
      class="sticky bottom-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/95 dark:bg-amber-950/80 backdrop-blur p-4 shadow-lg"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-amber-900 dark:text-amber-200">
          Cancel {{ selectedActiveSubscriptions.length }} subscription{{ selectedActiveSubscriptions.length === 1 ? '' : 's' }}
          → Save
          <span class="font-semibold">{{ formatMoney(selectedCancelMonthly) }}/mo</span>
          ({{ formatMoney(selectedCancelAnnual) }}/yr)
        </p>

        <div class="flex items-center gap-2">
          <UButton variant="outline" color="neutral" size="sm" @click="clearSelection">
            Clear
          </UButton>
          <UButton size="sm" :loading="cancellingSelected" @click="confirmSelectedCancellation">
            Confirm cancellations
          </UButton>
        </div>
      </div>
    </div>

    <UModal v-model:open="createOpen" title="Add Subscription" class="bp-modal-form">
      <template #body>
        <form class="space-y-4" @submit.prevent="createSubscription">
          <UFormField label="Name" required>
            <UInput v-model="createForm.name" placeholder="e.g. Netflix" />
          </UFormField>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <UFormField label="Amount" required>
              <UInput v-model.number="createForm.amount" type="number" step="0.01" min="0.01" />
            </UFormField>
            <UFormField label="Frequency" required>
              <USelect v-model="createForm.frequency" :items="frequencyOptions" />
            </UFormField>
          </div>

          <div class="grid grid-cols-1 gap-4">
            <UFormField label="Account">
              <USelect v-model="createForm.accountId" :items="accountOptions" />
            </UFormField>
            <UFormField label="Category">
              <USelect v-model="createForm.categoryId" :items="categoryOptions" />
            </UFormField>
          </div>

          <UFormField label="Next Billing Date">
            <UInput v-model="createForm.nextBilling" type="date" />
          </UFormField>

          <UFormField label="Notes">
            <UTextarea v-model="createForm.notes" :rows="3" placeholder="Optional notes" />
          </UFormField>

          <p v-if="createError" class="text-sm text-red-500">{{ createError }}</p>

          <div class="flex justify-end gap-2 pt-2">
            <UButton type="button" variant="outline" color="neutral" @click="createOpen = false">Cancel</UButton>
            <UButton type="submit" :loading="creating">Add Subscription</UButton>
          </div>
        </form>
      </template>
    </UModal>

    <UModal v-model:open="detailOpen" title="Edit Subscription" class="bp-modal-form">
      <template #body>
        <form v-if="selectedSubscription" class="space-y-4" @submit.prevent="saveDetail">
          <UFormField label="Name" required>
            <UInput v-model="detailForm.name" />
          </UFormField>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <UFormField label="Amount" required>
              <UInput v-model.number="detailForm.amount" type="number" step="0.01" min="0.01" />
            </UFormField>
            <UFormField label="Frequency" required>
              <USelect v-model="detailForm.frequency" :items="frequencyOptions" />
            </UFormField>
          </div>

          <div class="grid grid-cols-1 gap-4">
            <UFormField label="Account">
              <USelect v-model="detailForm.accountId" :items="accountOptions" />
            </UFormField>
            <UFormField label="Category">
              <USelect v-model="detailForm.categoryId" :items="categoryOptions" />
            </UFormField>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <UFormField label="Status">
              <USelect v-model="detailForm.status" :items="statusOptions" />
            </UFormField>

            <UFormField label="Next Billing Date">
              <UInput v-model="detailForm.nextBilling" type="date" />
            </UFormField>
          </div>

          <UFormField label="Notes">
            <UTextarea v-model="detailForm.notes" :rows="3" />
          </UFormField>

          <p v-if="detailError" class="text-sm text-red-500">{{ detailError }}</p>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2">
            <UButton type="button" color="error" variant="outline" :loading="deleting" @click="deleteSelectedSubscription">
              Delete
            </UButton>
            <div class="flex items-center gap-2">
              <UButton type="button" variant="outline" color="neutral" @click="detailOpen = false">Cancel</UButton>
              <UButton type="submit" :loading="savingDetail">Save Changes</UButton>
            </div>
          </div>
        </form>
      </template>
    </UModal>
  </div>
</template>
