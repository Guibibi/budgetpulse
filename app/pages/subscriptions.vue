<script setup lang="ts">
import { buildGroupedLeafCategoryItems } from '../utils/categories'

definePageMeta({ middleware: 'auth', layout: 'default', title: 'Subscriptions' })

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

interface UnconfirmedPattern {
  merchantName: string
  estimatedAmount: number
  estimatedFrequency: 'monthly' | 'yearly' | 'weekly' | 'irregular'
  occurrences: number
  confidence: number
  lastSeen: string
  sampleTransactionIds: string[]
  accountId: string
  accountName: string
}

const toast = useToast()
const route = useRoute()
const NO_ACCOUNT_VALUE = '__no_account__'
const NO_CATEGORY_VALUE = '__no_category__'

const loading = ref(true)
const errorMessage = ref('')
const subscriptions = ref<SubscriptionResponse[]>([])
const unconfirmedPatterns = ref<UnconfirmedPattern[]>([])
const unconfirmedLoading = ref(true)
const unconfirmedError = ref('')
const dismissingUnconfirmedKeys = ref<string[]>([])
const recurringReviewSectionRef = ref<HTMLElement | null>(null)
const recurringReviewHighlight = ref(false)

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

function unconfirmedPatternKey(pattern: UnconfirmedPattern) {
  return `${pattern.merchantName}::${pattern.accountId}`
}

function isUnconfirmedPatternDismissing(pattern: UnconfirmedPattern) {
  return dismissingUnconfirmedKeys.value.includes(unconfirmedPatternKey(pattern))
}

function frequencyText(value: 'monthly' | 'yearly' | 'weekly' | 'irregular') {
  if (value === 'weekly') return 'week'
  if (value === 'yearly') return 'year'
  if (value === 'irregular') return 'irregular'
  return 'month'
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
    errorMessage.value = e?.data?.statusMessage ?? 'Could not load subscriptions. Try refreshing.'
    subscriptions.value = []
  } finally {
    loading.value = false
  }
}

async function loadUnconfirmedPatterns() {
  unconfirmedLoading.value = true
  unconfirmedError.value = ''

  try {
    const response = await $fetch<{ patterns: UnconfirmedPattern[] }>('/api/subscriptions/unconfirmed')
    unconfirmedPatterns.value = response.patterns
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    unconfirmedError.value = e?.data?.statusMessage ?? 'Could not load recurring review suggestions right now.'
    unconfirmedPatterns.value = []
  } finally {
    unconfirmedLoading.value = false
  }
}

async function dismissUnconfirmedPattern(pattern: UnconfirmedPattern) {
  const key = unconfirmedPatternKey(pattern)
  if (dismissingUnconfirmedKeys.value.includes(key)) return

  dismissingUnconfirmedKeys.value = [...dismissingUnconfirmedKeys.value, key]
  const previous = unconfirmedPatterns.value
  unconfirmedPatterns.value = unconfirmedPatterns.value.filter(item => unconfirmedPatternKey(item) !== key)

  try {
    await $fetch('/api/subscriptions/dismiss-pattern', {
      method: 'POST',
      body: { merchantName: pattern.merchantName },
    })
  } catch {
    unconfirmedPatterns.value = previous
    toast.add({ title: `Could not dismiss ${pattern.merchantName}.`, color: 'error' })
  } finally {
    dismissingUnconfirmedKeys.value = dismissingUnconfirmedKeys.value.filter(item => item !== key)
  }
}

function prefillCreateFromUnconfirmed(pattern: UnconfirmedPattern) {
  createError.value = ''
  createForm.value = {
    name: pattern.merchantName,
    amount: pattern.estimatedAmount,
    frequency: pattern.estimatedFrequency === 'irregular' ? 'monthly' : pattern.estimatedFrequency,
    accountId: pattern.accountId,
    categoryId: NO_CATEGORY_VALUE,
    nextBilling: '',
    notes: '',
  }
  createOpen.value = true
}

async function createSubscription() {
  if (!createForm.value.name.trim()) {
    createError.value = 'Enter a subscription name.'
    return
  }

  if (!Number.isFinite(createForm.value.amount) || createForm.value.amount <= 0) {
    createError.value = 'Enter an amount greater than 0.'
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
    await Promise.all([
      loadSubscriptions(),
      loadUnconfirmedPatterns(),
    ])
    toast.add({ title: 'Subscription added' })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    createError.value = e?.data?.statusMessage ?? 'Could not add this subscription. Try again.'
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
    detailError.value = 'Enter a subscription name.'
    return
  }

  if (!Number.isFinite(detailForm.value.amount) || detailForm.value.amount <= 0) {
    detailError.value = 'Enter an amount greater than 0.'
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
    detailError.value = e?.data?.statusMessage ?? 'Could not save your changes. Try again.'
  } finally {
    savingDetail.value = false
  }
}

async function deleteSelectedSubscription() {
  if (!selectedSubscriptionId.value) return

  if (!confirm('Delete this subscription? This cannot be undone.')) {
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
    detailError.value = e?.data?.statusMessage ?? 'Could not delete this subscription. Try again.'
  } finally {
    deleting.value = false
  }
}

async function toggleFlag(subscription: SubscriptionResponse) {
  const nextStatus = subscription.status === 'flagged' ? 'active' : 'flagged'
  try {
    await updateSubscription(subscription.id, { status: nextStatus })
  } catch {
    toast.add({ title: 'Could not update subscription status.', color: 'error' })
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
    toast.add({ title: 'Could not update subscription status.', color: 'error' })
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
    toast.add({ title: 'Selected subscriptions marked as cancelled.' })
  } catch {
    toast.add({ title: 'Could not cancel one or more subscriptions.', color: 'error' })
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
    detectionError.value = e?.data?.statusMessage ?? 'Could not scan transactions right now. Try again.'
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
    toast.add({ title: `${suggestion.merchantName} subscription added.` })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    toast.add({
      title: e?.data?.statusMessage ?? `Could not add ${suggestion.merchantName}.`,
      color: 'error',
    })
  } finally {
    removeConfirmingSuggestion(suggestion)
  }
}

let reviewHighlightTimeout: ReturnType<typeof setTimeout> | null = null

async function revealRecurringReviewIfRequested() {
  if (route.query.review !== 'recurring' || unconfirmedPatterns.value.length === 0) return

  await nextTick()
  recurringReviewSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  recurringReviewHighlight.value = true

  if (reviewHighlightTimeout) {
    clearTimeout(reviewHighlightTimeout)
  }

  reviewHighlightTimeout = setTimeout(() => {
    recurringReviewHighlight.value = false
  }, 1800)
}

watch(
  () => route.query.review,
  () => {
    revealRecurringReviewIfRequested()
  },
)

watch(
  () => unconfirmedPatterns.value.length,
  () => {
    revealRecurringReviewIfRequested()
  },
)

onMounted(() => {
  loadSubscriptions()
  loadUnconfirmedPatterns()
  revealRecurringReviewIfRequested()
})

onBeforeUnmount(() => {
  if (reviewHighlightTimeout) {
    clearTimeout(reviewHighlightTimeout)
  }
})
</script>

<template>
  <div class="bp-page-shell bp-page-shell--wide space-y-6">
    <section class="flex flex-wrap items-end justify-between gap-4">
      <div class="space-y-1.5">
        <h1 class="text-2xl font-semibold tracking-tight text-gray-100">Subscriptions</h1>
        <p class="text-sm text-gray-400">
          Keep recurring charges visible and easy to manage in one place.
        </p>
      </div>

      <div class="flex items-center gap-2 self-start sm:self-auto">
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
    </section>

    <section class="bp-surface-panel bp-accent-rail p-4 sm:p-5">
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div class="bp-metric-chip">
          <p class="bp-metric-label">Monthly Spend</p>
          <p class="bp-metric-value text-gray-100">{{ formatMoney(totalMonthly) }}</p>
        </div>
        <div class="bp-metric-chip">
          <p class="bp-metric-label">Annual Spend</p>
          <p class="bp-metric-value text-gray-100">{{ formatMoney(totalAnnual) }}</p>
        </div>
        <div class="bp-metric-chip">
          <p class="bp-metric-label">Active</p>
          <p class="bp-metric-value text-emerald-300">{{ activeSubscriptions.length }}</p>
        </div>
        <div class="bp-metric-chip">
          <p class="bp-metric-label">Needs Attention</p>
          <p class="bp-metric-value text-amber-300">{{ attentionCount }}</p>
        </div>
      </div>
    </section>

    <section
      v-if="unconfirmedLoading || unconfirmedError || unconfirmedPatterns.length > 0"
      ref="recurringReviewSectionRef"
      class="bp-surface-panel bp-accent-rail p-4 sm:p-5"
      :class="{ 'bp-review-highlight': recurringReviewHighlight }"
    >
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-lg font-semibold text-gray-100">Unconfirmed Recurring Patterns</h2>
          <p class="text-xs text-gray-500">Potential repeats from recent transactions that still need your call.</p>
        </div>
        <UBadge color="warning" variant="soft">{{ unconfirmedPatterns.length }}</UBadge>
      </div>

      <div v-if="unconfirmedLoading" class="space-y-2">
        <div v-for="item in 3" :key="item" class="h-22 animate-pulse rounded-lg bg-gray-800/70" />
      </div>

      <UAlert v-else-if="unconfirmedError" color="error" :description="unconfirmedError" />

      <div v-else class="space-y-2">
        <article
          v-for="pattern in unconfirmedPatterns"
          :key="unconfirmedPatternKey(pattern)"
          class="rounded-lg border border-gray-700 bg-gray-900/50 p-3"
        >
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-sm font-semibold text-gray-100">{{ pattern.merchantName }}</p>
              <p class="text-sm text-gray-300">
                {{ formatMoney(pattern.estimatedAmount) }} / {{ frequencyText(pattern.estimatedFrequency) }}
              </p>
              <p class="text-xs text-gray-500">
                {{ pattern.occurrences }} occurrences • Last seen {{ formatDate(pattern.lastSeen) }}
              </p>
            </div>
            <UBadge :color="pattern.confidence >= 0.8 ? 'success' : 'warning'" variant="soft">
              {{ Math.round(pattern.confidence * 100) }}%
            </UBadge>
          </div>

          <div class="mt-3 flex flex-wrap items-center justify-end gap-2">
            <UButton size="xs" icon="i-heroicons-plus" @click="prefillCreateFromUnconfirmed(pattern)">
              Add to Subscriptions
            </UButton>
            <UButton
              size="xs"
              variant="outline"
              color="neutral"
              :loading="isUnconfirmedPatternDismissing(pattern)"
              @click="dismissUnconfirmedPattern(pattern)"
            >
              Dismiss
            </UButton>
          </div>
        </article>
      </div>
    </section>

    <UAlert v-if="errorMessage" color="error" :description="errorMessage" />

    <div v-if="loading" class="space-y-3">
      <div v-for="i in 3" :key="i" class="h-28 animate-pulse rounded-xl bg-gray-800/80" />
    </div>

    <template v-else>
      <div
        v-if="!hasSubscriptions"
        class="bp-surface-panel bp-accent-rail rounded-xl border border-dashed border-gray-700 p-10 text-center"
      >
        <UIcon name="i-heroicons-arrow-path-rounded-square" class="mx-auto h-12 w-12 text-primary-500/70" />
        <h2 class="mt-3 text-lg font-semibold text-gray-100">Track your recurring charges</h2>
        <p class="mt-1 text-sm text-gray-400">
          Add subscriptions manually or scan synced transactions to detect them automatically.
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

      <section v-else class="bp-surface-panel bp-accent-rail p-4 sm:p-5">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-lg font-semibold text-gray-100">Active Subscriptions</h2>
          <p class="text-xs uppercase tracking-[0.12em] text-gray-500">Select cards to preview savings</p>
        </div>

        <div v-if="activeSubscriptions.length === 0" class="rounded-xl border border-gray-700 bg-gray-900/60 p-4 text-sm text-gray-400">
          No active subscriptions.
        </div>

        <div v-else class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <div v-for="subscription in activeSubscriptions" :key="subscription.id" class="relative">
            <div class="absolute left-3 top-3 z-10 rounded-md bg-[#2a221d]/90 px-1">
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

      <section class="bp-surface-panel bp-accent-rail p-4 sm:p-5">
        <button
          class="w-full flex items-center justify-between"
          type="button"
          @click="attentionExpanded = !attentionExpanded"
        >
          <h2 class="text-lg font-semibold text-gray-100">Needs your attention</h2>
          <div class="flex items-center gap-2">
            <UBadge color="warning" variant="soft">{{ attentionCount }}</UBadge>
            <UIcon :name="attentionExpanded ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="w-5 h-5 text-gray-500" />
          </div>
        </button>

        <div v-if="attentionExpanded" class="mt-4 space-y-3">
          <p v-if="attentionSubscriptions.length === 0" class="text-sm text-gray-400">
            No subscriptions need attention right now.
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

      <section class="bp-surface-panel bp-accent-rail p-4 sm:p-5">
        <button
          class="w-full flex items-center justify-between"
          type="button"
          @click="cancelledExpanded = !cancelledExpanded"
        >
          <h2 class="text-lg font-semibold text-gray-100">Cancelled</h2>
          <div class="flex items-center gap-2">
            <UBadge color="neutral" variant="soft">{{ cancelledSubscriptions.length }}</UBadge>
            <UIcon :name="cancelledExpanded ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="w-5 h-5 text-gray-500" />
          </div>
        </button>

        <div v-if="cancelledExpanded" class="mt-4 space-y-3">
          <p class="text-xs text-gray-500">
            We'll watch for any new charges after your next sync.
          </p>

          <p v-if="cancelledSubscriptions.length === 0" class="text-sm text-gray-400">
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
        class="bp-surface-panel bp-accent-rail p-4 sm:p-5"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-lg font-semibold text-gray-100">Auto-detection</h2>
            <p class="text-xs text-gray-500">Scan synced transactions to find likely recurring charges.</p>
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

        <p v-if="!scanning && detectionSuggestions.length === 0 && !detectionError" class="mt-3 text-sm text-gray-400">
          No suggestions yet. Sync your accounts, then run a scan.
        </p>

        <div v-if="visibleSuggestions.length > 0" class="mt-4 grid gap-3 md:grid-cols-2">
          <article
            v-for="suggestion in visibleSuggestions"
            :key="suggestionKey(suggestion)"
            class="rounded-lg border border-gray-700 bg-gray-900/50 p-3"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <p class="font-semibold text-gray-100">{{ suggestion.merchantName }}</p>
                <p class="text-sm text-gray-300">
                  {{ formatMoney(suggestion.amount) }} {{ suggestion.frequency }} • {{ suggestion.occurrences }} matches
                </p>
                <p class="text-xs text-gray-500">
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
                Add subscription
              </UButton>
            </div>
          </article>
        </div>
      </section>
    </template>

    <div
      v-if="hasWhatIfSelection"
      class="bp-accent-notice sticky bottom-4 rounded-xl p-4 shadow-lg"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-amber-100">
          If you cancel {{ selectedActiveSubscriptions.length }} subscription{{ selectedActiveSubscriptions.length === 1 ? '' : 's' }}, you'll save
          <span class="font-semibold">{{ formatMoney(selectedCancelMonthly) }}/mo</span>
          ({{ formatMoney(selectedCancelAnnual) }}/yr)
        </p>

        <div class="flex items-center gap-2">
          <UButton variant="outline" color="neutral" size="sm" @click="clearSelection">
            Clear
          </UButton>
          <UButton size="sm" :loading="cancellingSelected" @click="confirmSelectedCancellation">
            Mark as cancelled
          </UButton>
        </div>
      </div>
    </div>

    <UModal v-model:open="createOpen" title="Add Subscription" class="bp-modal-form">
      <template #body>
        <form class="space-y-4" @submit.prevent="createSubscription">
          <UFormField label="Name" required>
            <UInput v-model="createForm.name" placeholder="e.g. Netflix or Spotify" />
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
            <UTextarea v-model="createForm.notes" :rows="3" placeholder="Optional: plan, renewal details, or cancellation notes" />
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

<style scoped>
.bp-review-highlight {
  animation: bp-review-pulse 1.3s ease;
}

@keyframes bp-review-pulse {
  0% {
    border-left-color: color-mix(in oklch, var(--color-primary-200) 92%, white);
    box-shadow: 0 0 0 0 color-mix(in oklch, var(--color-primary-500) 32%, transparent);
  }
  100% {
    border-left-color: color-mix(in oklch, var(--color-primary-500) 72%, var(--color-gray-300) 28%);
    box-shadow: 0 0 0 18px transparent;
  }
}
</style>
