<script setup lang="ts">
import type { TooltipItem } from 'chart.js'

definePageMeta({ middleware: 'auth', layout: 'default', title: 'Savings Goal' })

const SavingsProjectionChart = defineAsyncComponent(
  () => import('~/components/charts/SavingsProjectionChart.client.vue'),
)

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
  createdAt: string
  completedAt: string | null
  progress: number
  eta: string | null
}

interface SavingsTransaction {
  id: string
  amount: number
  note: string | null
  date: string
  createdAt: string
}

interface SavingsTransactionPostResponse {
  transaction: SavingsTransaction
  bucket: {
    id: string
    currentAmount: number
    targetAmount: number
    progress: number
    status: 'active' | 'paused' | 'completed'
  }
}

const route = useRoute()
const toast = useToast()

const bucketId = computed(() => {
  const raw = route.params.id
  if (Array.isArray(raw)) return raw[0] ?? ''
  return typeof raw === 'string' ? raw : ''
})

const bucket = ref<SavingsBucket | null>(null)
const loading = ref(true)
const loadError = ref('')

const savingBucket = ref(false)
const saveBucketError = ref('')
const editForm = ref({
  name: '',
  icon: '',
  color: '',
  targetAmount: 0,
  monthlyContribution: 0,
  targetDate: '',
  status: 'active' as 'active' | 'paused' | 'completed',
})

const transactionsLoading = ref(false)
const transactionsError = ref('')
const bucketTransactions = ref<SavingsTransaction[]>([])

const postingTransaction = ref(false)
const transactionError = ref('')
const transactionForm = ref({
  type: 'deposit' as 'deposit' | 'withdrawal',
  amount: 0,
  note: '',
  date: new Date().toISOString().slice(0, 10),
})

const deletingBucket = ref(false)
const scenarioContribution = ref(0)
const fallbackProjectionMonths = 12
let projectionSeeded = false

type TargetDatePaceState = 'missing' | 'invalid' | 'completed' | 'unreachable' | 'ready'

interface TargetDatePace {
  state: TargetDatePaceState
  amount: number | null
  monthsAvailable: number | null
}

const safeScenarioContribution = computed(() => {
  if (!Number.isFinite(scenarioContribution.value)) return 0
  return Math.max(0, scenarioContribution.value)
})

const targetDatePace = computed<TargetDatePace>(() => {
  if (!bucket.value?.targetDate) {
    return { state: 'missing', amount: null, monthsAvailable: null }
  }

  const targetDate = parseDateAtUtcStart(bucket.value.targetDate)
  if (!targetDate) {
    return { state: 'invalid', amount: null, monthsAvailable: null }
  }

  const remainingAmount = Math.max(0, bucket.value.targetAmount - bucket.value.currentAmount)
  if (remainingAmount <= 0) {
    return { state: 'completed', amount: 0, monthsAvailable: 0 }
  }

  const monthsAvailable = getContributionMonthsAvailable(new Date(), targetDate)
  if (monthsAvailable <= 0) {
    return { state: 'unreachable', amount: null, monthsAvailable: 0 }
  }

  const amount = Math.ceil((remainingAmount / monthsAvailable) * 100) / 100
  return { state: 'ready', amount, monthsAvailable }
})

const targetDatePaceLabel = computed(() => {
  if (targetDatePace.value.state === 'ready') {
    return `${formatMoney(targetDatePace.value.amount ?? 0, 2)}/mo`
  }

  if (targetDatePace.value.state === 'completed') return 'Already funded'
  if (targetDatePace.value.state === 'unreachable') return 'Date too soon'
  if (targetDatePace.value.state === 'invalid') return 'Invalid date'
  return 'Set target date'
})

const statusOptions = [
  { label: 'Active', value: 'active' },
  { label: 'Paused', value: 'paused' },
  { label: 'Completed', value: 'completed' },
]

const horizonMonths = computed(() => {
  if (!bucket.value) return fallbackProjectionMonths

  const baseline = estimateMonthsToGoal(
    bucket.value.currentAmount,
    bucket.value.targetAmount,
    bucket.value.monthlyContribution,
  )
  const scenario = estimateMonthsToGoal(
    bucket.value.currentAmount,
    bucket.value.targetAmount,
    safeScenarioContribution.value,
  )

  const completionMonths = [baseline, scenario].filter((value): value is number => value != null)
  if (completionMonths.length === 0) return fallbackProjectionMonths

  return Math.max(...completionMonths)
})

const baselineProjection = computed(() =>
  buildProjection(bucket.value?.monthlyContribution ?? 0, horizonMonths.value),
)

const scenarioProjection = computed(() =>
  buildProjection(safeScenarioContribution.value, horizonMonths.value),
)

const timeDifferenceMonths = computed(() => {
  const baselineMonths = baselineProjection.value.monthsToGoal
  const scenarioMonths = scenarioProjection.value.monthsToGoal
  if (baselineMonths == null || scenarioMonths == null) return null
  return baselineMonths - scenarioMonths
})

const projectionSummary = computed(() => {
  if (!bucket.value) return ''

  const baselineMonths = baselineProjection.value.monthsToGoal
  const scenarioMonths = scenarioProjection.value.monthsToGoal

  if (bucket.value.status === 'completed') {
    return 'Goal reached. Use this to model your next target pace.'
  }

  if (baselineMonths == null && scenarioMonths == null) {
    return 'This goal will not move until a monthly contribution is set.'
  }

  if (baselineMonths == null && scenarioMonths != null) {
    return `At ${formatMoney(safeScenarioContribution.value)}/mo, this goal would complete in about ${scenarioMonths} month${scenarioMonths === 1 ? '' : 's'}.`
  }

  if (baselineMonths != null && scenarioMonths == null) {
    return 'This what-if value pauses progress. Increase the monthly amount to keep momentum.'
  }

  if (baselineMonths == null || scenarioMonths == null) {
    return ''
  }

  const delta = baselineMonths - scenarioMonths
  if (delta > 0) {
    return `This gets you there about ${delta} month${delta === 1 ? '' : 's'} faster.`
  }
  if (delta < 0) {
    return `This slows the goal by about ${Math.abs(delta)} month${Math.abs(delta) === 1 ? '' : 's'}.`
  }

  return 'Same completion timeline as your current contribution.'
})

const chartData = computed(() => {
  const baseline = baselineProjection.value.timeline
  const scenario = scenarioProjection.value.timeline
  if (baseline.length === 0 || scenario.length === 0) return null

  const clampSeriesToGoal = (timeline: Array<{ month: string, amount: number }>, monthsToGoal: number | null) =>
    timeline.map((point, index) => (monthsToGoal != null && index > monthsToGoal ? null : point.amount))

  return {
    labels: baseline.map(point => formatMonthLabel(point.month)),
    datasets: [
      {
        label: 'Current pace',
        data: clampSeriesToGoal(baseline, baselineProjection.value.monthsToGoal),
        borderColor: '#c9956a',
        backgroundColor: 'rgba(201, 149, 106, 0.16)',
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.28,
        fill: false,
      },
      {
        label: `What-if (${formatMoney(safeScenarioContribution.value)}/mo)`,
        data: clampSeriesToGoal(scenario, scenarioProjection.value.monthsToGoal),
        borderColor: '#9cc4ad',
        backgroundColor: 'rgba(156, 196, 173, 0.16)',
        borderWidth: 2,
        borderDash: [6, 4],
        pointRadius: 0,
        tension: 0.28,
        fill: false,
      },
    ],
  }
})

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'top' as const,
    },
    tooltip: {
      callbacks: {
        label: (context: TooltipItem<'line'>) => {
          const label = context.dataset.label ?? ''
          return `${label}: ${formatMoney(context.parsed.y ?? 0)}`
        },
      },
    },
  },
  scales: {
    y: {
      ticks: {
        callback: (value: number | string) => formatMoney(Number(value)),
      },
    },
  },
}

function formatMoney(value: number, digits = 0) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

function formatDate(dateValue: string | null) {
  if (!dateValue) return '—'

  const safeValue = dateValue.includes('T') ? dateValue : `${dateValue}T00:00:00`
  const date = new Date(safeValue)
  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function formatMonthLabel(month: string) {
  if (!month) return ''
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  const date = new Date(Date.UTC(year, monthNumber - 1, 1))
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

function getMonthKeyFromNow(offsetMonths: number) {
  const now = new Date()
  const monthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offsetMonths, 1))
  const year = monthDate.getUTCFullYear()
  const month = String(monthDate.getUTCMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

function addMonthsIso(fromDate: Date, months: number) {
  const date = new Date(Date.UTC(fromDate.getUTCFullYear(), fromDate.getUTCMonth() + months, fromDate.getUTCDate()))
  return date.toISOString()
}

function addUtcMonths(fromDate: Date, months: number) {
  return new Date(Date.UTC(fromDate.getUTCFullYear(), fromDate.getUTCMonth() + months, fromDate.getUTCDate()))
}

function parseDateAtUtcStart(dateValue: string) {
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue)
  if (dateOnlyMatch) {
    const [, year, month, day] = dateOnlyMatch
    return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  }

  const parsed = new Date(dateValue)
  if (Number.isNaN(parsed.getTime())) return null

  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()))
}

function getContributionMonthsAvailable(fromDate: Date, targetDate: Date) {
  const startOfTodayUtc = new Date(Date.UTC(fromDate.getUTCFullYear(), fromDate.getUTCMonth(), fromDate.getUTCDate()))
  let months = ((targetDate.getUTCFullYear() - startOfTodayUtc.getUTCFullYear()) * 12)
    + (targetDate.getUTCMonth() - startOfTodayUtc.getUTCMonth())

  if (months < 0) return 0

  const monthStepDate = addUtcMonths(startOfTodayUtc, months)
  if (monthStepDate.getTime() > targetDate.getTime()) {
    months -= 1
  }

  return Math.max(0, months)
}

function estimateMonthsToGoal(currentAmount: number, targetAmount: number, monthlyContribution: number) {
  if (targetAmount <= currentAmount) return 0
  if (monthlyContribution <= 0) return null

  const months = Math.ceil((targetAmount - currentAmount) / monthlyContribution)
  if (!Number.isFinite(months) || months < 0) return null
  return months
}

function buildProjection(monthlyContribution: number, horizon: number) {
  if (!bucket.value) {
    return { monthsToGoal: null as number | null, eta: null as string | null, timeline: [] as Array<{ month: string, amount: number }> }
  }

  const currentAmount = Math.max(0, bucket.value.currentAmount)
  const targetAmount = Math.max(currentAmount, bucket.value.targetAmount)
  const safeMonthly = Math.max(0, monthlyContribution)
  const monthsToGoal = estimateMonthsToGoal(currentAmount, targetAmount, safeMonthly)

  const timeline = Array.from({ length: horizon + 1 }, (_, index) => ({
    month: getMonthKeyFromNow(index),
    amount: Math.round((safeMonthly > 0 ? Math.min(targetAmount, currentAmount + (safeMonthly * index)) : currentAmount) * 100) / 100,
  }))

  const eta = monthsToGoal == null ? null : addMonthsIso(new Date(), monthsToGoal)

  return { monthsToGoal, eta, timeline }
}

function setScenarioContribution(value: number) {
  const safeValue = Number.isFinite(value) ? value : 0
  scenarioContribution.value = Math.max(0, Math.round(safeValue * 100) / 100)
}

function bumpScenario(delta: number) {
  setScenarioContribution(safeScenarioContribution.value + delta)
}

function applyScenarioToEditForm() {
  editForm.value.monthlyContribution = safeScenarioContribution.value
  toast.add({ title: 'What-if amount copied to Edit Goal' })
}

function applyTargetDatePace() {
  if (targetDatePace.value.state !== 'ready' || targetDatePace.value.amount == null) return

  setScenarioContribution(targetDatePace.value.amount)
  toast.add({ title: 'Target-date pace applied to what-if' })
}

function syncEditFormFromBucket(nextBucket: SavingsBucket) {
  editForm.value = {
    name: nextBucket.name,
    icon: nextBucket.icon ?? '',
    color: nextBucket.color ?? '#f59e0b',
    targetAmount: nextBucket.targetAmount,
    monthlyContribution: nextBucket.monthlyContribution,
    targetDate: nextBucket.targetDate ?? '',
    status: nextBucket.status,
  }

  if (!projectionSeeded) {
    const baseline = Math.max(0, nextBucket.monthlyContribution)
    setScenarioContribution(baseline > 0 ? baseline + 100 : 100)
    projectionSeeded = true
  }
}

async function loadBucket() {
  if (!bucketId.value) {
    throw createError({ statusCode: 400, statusMessage: 'Bucket id is required' })
  }

  const response = await $fetch<SavingsBucket>(`/api/savings/${bucketId.value}`)
  bucket.value = response
  syncEditFormFromBucket(response)
}

async function loadTransactions() {
  if (!bucketId.value) return

  transactionsLoading.value = true
  transactionsError.value = ''

  try {
    bucketTransactions.value = await $fetch<SavingsTransaction[]>(`/api/savings/${bucketId.value}/transactions`)
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    transactionsError.value = e?.data?.statusMessage ?? 'Failed to load bucket transactions.'
    bucketTransactions.value = []
  } finally {
    transactionsLoading.value = false
  }
}

async function loadPage() {
  if (!bucketId.value) return

  loading.value = true
  loadError.value = ''

  try {
    await loadBucket()
    await loadTransactions()
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    loadError.value = e?.data?.statusMessage ?? 'Failed to load savings goal.'
    bucket.value = null
  } finally {
    loading.value = false
  }
}

async function saveBucketChanges() {
  if (!bucket.value) return

  if (!editForm.value.name.trim()) {
    saveBucketError.value = 'Bucket name is required.'
    return
  }

  if (!Number.isFinite(editForm.value.targetAmount) || editForm.value.targetAmount <= 0) {
    saveBucketError.value = 'Target amount must be greater than 0.'
    return
  }

  if (!Number.isFinite(editForm.value.monthlyContribution) || editForm.value.monthlyContribution < 0) {
    saveBucketError.value = 'Monthly contribution must be 0 or greater.'
    return
  }

  savingBucket.value = true
  saveBucketError.value = ''

  try {
    const updated = await $fetch<SavingsBucket>(`/api/savings/${bucket.value.id}`, {
      method: 'PUT',
      body: {
        name: editForm.value.name,
        icon: editForm.value.icon,
        color: editForm.value.color,
        targetAmount: editForm.value.targetAmount,
        monthlyContribution: editForm.value.monthlyContribution,
        targetDate: editForm.value.targetDate || null,
        status: editForm.value.status,
      },
    })

    bucket.value = updated
    syncEditFormFromBucket(updated)
    toast.add({ title: 'Bucket updated' })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    saveBucketError.value = e?.data?.statusMessage ?? 'Failed to update bucket.'
  } finally {
    savingBucket.value = false
  }
}

async function toggleBucketStatus() {
  if (!bucket.value) return

  const status = bucket.value.status === 'paused' ? 'active' : 'paused'

  try {
    const updated = await $fetch<SavingsBucket>(`/api/savings/${bucket.value.id}`, {
      method: 'PUT',
      body: { status },
    })

    bucket.value = updated
    syncEditFormFromBucket(updated)
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Failed to update status', color: 'error' })
  }
}

async function submitTransaction() {
  if (!bucket.value) return

  const absoluteAmount = Math.abs(transactionForm.value.amount)
  if (!Number.isFinite(absoluteAmount) || absoluteAmount <= 0) {
    transactionError.value = 'Amount must be greater than 0.'
    return
  }

  postingTransaction.value = true
  transactionError.value = ''

  const signedAmount = transactionForm.value.type === 'withdrawal'
    ? -absoluteAmount
    : absoluteAmount

  try {
    await $fetch<SavingsTransactionPostResponse>(`/api/savings/${bucket.value.id}/transactions`, {
      method: 'POST',
      body: {
        amount: signedAmount,
        note: transactionForm.value.note,
        date: transactionForm.value.date,
      },
    })

    transactionForm.value.amount = 0
    transactionForm.value.note = ''
    await loadBucket()
    await loadTransactions()
    toast.add({ title: 'Transaction added' })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    transactionError.value = e?.data?.statusMessage ?? 'Failed to post transaction.'
  } finally {
    postingTransaction.value = false
  }
}

async function deleteBucket() {
  if (!bucket.value) return

  const confirmed = window.confirm(`Delete "${bucket.value.name}" and all of its transactions?`)
  if (!confirmed) return

  deletingBucket.value = true

  try {
    await $fetch(`/api/savings/${bucket.value.id}`, {
      method: 'DELETE',
    })
    toast.add({ title: 'Bucket deleted' })
    await navigateTo('/savings')
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Failed to delete bucket', color: 'error' })
  } finally {
    deletingBucket.value = false
  }
}

watch(() => bucketId.value, () => {
  projectionSeeded = false
  loadPage()
}, { immediate: true })
</script>

<template>
  <div class="bp-page-shell bp-page-shell--wide space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2.5">
      <UButton to="/savings" variant="outline" color="neutral" size="sm" icon="i-heroicons-arrow-left">
        Back to Savings
      </UButton>
      <UButton
        variant="outline"
        color="neutral"
        size="sm"
        icon="i-heroicons-arrow-path"
        :loading="loading"
        @click="loadPage"
      >
        Refresh
      </UButton>
    </div>

    <UAlert v-if="loadError" color="error" :description="loadError" />

    <div v-if="loading" class="space-y-2.5">
      <div class="h-24 rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
      <div class="h-48 rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
      <div class="h-48 rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
    </div>

    <template v-else-if="bucket">
      <section class="bp-surface-panel bp-accent-rail p-3 space-y-2.5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="text-xs uppercase tracking-[0.12em] text-amber-200/70">Savings Goal</p>
            <h1 class="mt-1 text-xl font-semibold text-gray-100">
              <span class="mr-2">{{ bucket.icon || '🎯' }}</span>{{ bucket.name }}
            </h1>
            <p class="mt-1 text-sm text-gray-300">
              {{ formatMoney(bucket.currentAmount) }} saved of {{ formatMoney(bucket.targetAmount) }} target
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <UBadge
              size="sm"
              variant="soft"
              :color="bucket.status === 'completed' ? 'success' : (bucket.status === 'paused' ? 'warning' : 'neutral')"
            >
              {{ bucket.status }}
            </UBadge>
            <UButton
              size="xs"
              variant="soft"
              color="neutral"
              :icon="bucket.status === 'paused' ? 'i-heroicons-play' : 'i-heroicons-pause'"
              @click="toggleBucketStatus"
            >
              {{ bucket.status === 'paused' ? 'Resume' : 'Pause' }}
            </UButton>
          </div>
        </div>

        <div class="h-2.5 overflow-hidden rounded-full bg-gray-800">
          <div
            class="h-full transition-all duration-500"
            :style="{
              width: `${Math.min(100, Math.max(0, bucket.progress))}%`,
              backgroundColor: bucket.color || '#f59e0b',
            }"
          />
        </div>

        <div class="grid grid-cols-1 gap-2 text-xs text-gray-400 sm:grid-cols-2 lg:grid-cols-4">
          <p>
            Contribution:
            <span class="font-semibold text-gray-100">{{ formatMoney(bucket.monthlyContribution) }}/mo</span>
          </p>
          <p>
            ETA:
            <span class="font-semibold text-gray-100">{{ bucket.eta ? formatDate(bucket.eta) : 'No projection yet' }}</span>
          </p>
          <p>
            Target date:
            <span class="font-semibold text-gray-100">{{ formatDate(bucket.targetDate) }}</span>
          </p>
          <p>
            Target-date pace:
            <span class="font-semibold text-gray-100">{{ targetDatePaceLabel }}</span>
          </p>
        </div>
      </section>

      <section class="bp-surface-panel bp-accent-rail p-3 space-y-2.5">
        <div class="space-y-1">
          <h2 class="text-base font-semibold text-gray-100">Edit Goal</h2>
          <p class="text-sm text-gray-400">Update this goal, then save.</p>
        </div>

        <UFormField label="Name" required>
          <UInput v-model="editForm.name" size="sm" />
        </UFormField>

        <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <UFormField label="Icon">
            <UInput v-model="editForm.icon" size="sm" />
          </UFormField>
          <UFormField label="Color">
            <UInput v-model="editForm.color" size="sm" type="color" />
          </UFormField>
        </div>

        <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <UFormField label="Target ($)">
            <UInput v-model.number="editForm.targetAmount" size="sm" type="number" step="0.01" min="0.01" />
          </UFormField>
          <UFormField label="Monthly ($)">
            <UInput v-model.number="editForm.monthlyContribution" size="sm" type="number" step="0.01" min="0" />
          </UFormField>
        </div>

        <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <UFormField label="Target Date">
            <UInput v-model="editForm.targetDate" size="sm" type="date" />
          </UFormField>
          <UFormField label="Status">
            <USelect v-model="editForm.status" size="sm" :items="statusOptions" />
          </UFormField>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <p v-if="saveBucketError" class="text-sm text-red-500">{{ saveBucketError }}</p>
          <UButton size="sm" :loading="savingBucket" @click="saveBucketChanges">
            Save Changes
          </UButton>
        </div>
      </section>

      <section class="bp-surface-panel bp-accent-rail p-3 space-y-3">
        <div class="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 class="text-base font-semibold text-gray-100">Goal Speed Visualizer</h2>
            <p class="mt-1 text-sm text-gray-400">
              Compare your current pace against a what-if monthly contribution.
            </p>
          </div>

          <div class="w-full sm:w-auto sm:min-w-[16rem]">
            <UFormField label="What-if monthly contribution ($)">
              <UInput
                v-model.number="scenarioContribution"
                size="sm"
                type="number"
                step="1"
                min="0"
              />
            </UFormField>
          </div>
        </div>

        <div class="flex flex-wrap gap-1.5">
          <UButton size="xs" variant="soft" color="neutral" @click="bumpScenario(50)">
            +$50/mo
          </UButton>
          <UButton size="xs" variant="soft" color="neutral" @click="bumpScenario(100)">
            +$100/mo
          </UButton>
          <UButton size="xs" variant="soft" color="neutral" @click="bumpScenario(250)">
            +$250/mo
          </UButton>
          <UButton size="xs" variant="outline" color="neutral" @click="setScenarioContribution(bucket.monthlyContribution)">
            Reset to current
          </UButton>
          <UButton
            v-if="targetDatePace.state === 'ready'"
            size="xs"
            variant="soft"
            color="neutral"
            @click="applyTargetDatePace"
          >
            Match target date
          </UButton>
          <UButton size="xs" color="primary" @click="applyScenarioToEditForm">
            Use for goal
          </UButton>
        </div>

        <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <article class="bp-soft-card !p-2.5">
            <p class="text-xs text-gray-500">Current pace ETA</p>
            <p class="mt-1 text-sm font-semibold text-gray-100">
              {{ baselineProjection.eta ? formatDate(baselineProjection.eta) : 'No ETA' }}
            </p>
          </article>
          <article class="bp-soft-card !p-2.5">
            <p class="text-xs text-gray-500">What-if ETA</p>
            <p class="mt-1 text-sm font-semibold text-gray-100">
              {{ scenarioProjection.eta ? formatDate(scenarioProjection.eta) : 'No ETA' }}
            </p>
          </article>
          <article class="bp-soft-card !p-2.5">
            <p class="text-xs text-gray-500">Timeline change</p>
            <p class="mt-1 text-sm font-semibold text-gray-100">
              <template v-if="timeDifferenceMonths == null">—</template>
              <template v-else-if="timeDifferenceMonths > 0">{{ timeDifferenceMonths }} month{{ timeDifferenceMonths === 1 ? '' : 's' }} faster</template>
              <template v-else-if="timeDifferenceMonths < 0">{{ Math.abs(timeDifferenceMonths) }} month{{ Math.abs(timeDifferenceMonths) === 1 ? '' : 's' }} slower</template>
              <template v-else>Same pace</template>
            </p>
          </article>
        </div>

        <p class="text-sm text-gray-300">{{ projectionSummary }}</p>

        <div class="h-64 rounded-lg border border-stone-700/80 bg-stone-950/35 p-2.5">
          <SavingsProjectionChart v-if="chartData" :data="chartData" :options="chartOptions" />
        </div>
      </section>

      <details class="bp-surface-panel bp-accent-rail p-3">
        <summary class="cursor-pointer list-none">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 class="text-base font-semibold text-gray-100">Transactions</h2>
              <p class="mt-1 text-sm text-gray-400">Optional manual deposits and withdrawals.</p>
            </div>
            <span class="text-xs uppercase tracking-[0.1em] text-gray-500">Optional</span>
          </div>
        </summary>

        <div class="mt-3 space-y-3">
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <UFormField label="Type">
              <USelect
                v-model="transactionForm.type"
                size="sm"
                :items="[
                  { label: 'Deposit', value: 'deposit' },
                  { label: 'Withdrawal', value: 'withdrawal' },
                ]"
              />
            </UFormField>
            <UFormField label="Amount ($)">
              <UInput v-model.number="transactionForm.amount" size="sm" type="number" step="0.01" min="0.01" />
            </UFormField>
          </div>

          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <UFormField label="Date">
              <UInput v-model="transactionForm.date" size="sm" type="date" />
            </UFormField>
            <UFormField label="Note">
              <UInput v-model="transactionForm.note" size="sm" placeholder="Optional note" />
            </UFormField>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <p v-if="transactionError" class="text-sm text-red-500">{{ transactionError }}</p>
            <UButton size="sm" :loading="postingTransaction" @click="submitTransaction">
              Add Transaction
            </UButton>
          </div>

          <div class="space-y-2 border-t border-gray-800/70 pt-3">
            <h3 class="text-sm font-medium text-gray-200">History</h3>
            <p v-if="transactionsError" class="text-sm text-red-500">{{ transactionsError }}</p>
            <div v-else-if="transactionsLoading" class="space-y-2">
              <div v-for="i in 4" :key="i" class="h-9 rounded bg-gray-800/80 animate-pulse" />
            </div>
            <div v-else-if="bucketTransactions.length === 0" class="text-sm text-gray-500">
              No transactions yet.
            </div>
            <div
              v-else
              class="divide-y divide-gray-800/80"
            >
              <div
                v-for="tx in bucketTransactions"
                :key="tx.id"
                class="flex items-center justify-between gap-2 py-2"
              >
                <div class="min-w-0">
                  <p class="truncate text-sm text-gray-100">{{ tx.note || 'Savings movement' }}</p>
                  <p class="text-xs text-gray-500">{{ formatDate(tx.date) }}</p>
                </div>
                <span
                  class="text-sm font-semibold"
                  :class="tx.amount >= 0 ? 'text-emerald-300' : 'text-red-400'"
                >
                  {{ tx.amount >= 0 ? '+' : '' }}{{ formatMoney(tx.amount) }}
                </span>
              </div>
            </div>
          </div>

          <div class="flex justify-end">
            <UButton
              color="error"
              variant="outline"
              size="xs"
              icon="i-heroicons-trash"
              :loading="deletingBucket"
              @click="deleteBucket"
            >
              Delete Goal
            </UButton>
          </div>
        </div>
      </details>
    </template>
  </div>
</template>
