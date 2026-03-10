<script setup lang="ts">
import { Line } from 'vue-chartjs'
import { parseDate, type DateValue } from '@internationalized/date'
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js'

definePageMeta({ middleware: 'auth', layout: 'default', title: 'Debt' })

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler)

type DebtStrategy = 'avalanche' | 'snowball'
type SimulatorMode = 'payment' | 'targetDate'

interface DebtCard {
  id: string
  name: string
  balance: number
  creditLimit: number | null
  utilization: number | null
  interestRate: number
  minimumPayment: number
  monthlyInterest: number
  dailyInterest: number
}

interface DebtOverview {
  totalDebt: number
  totalMinPayment: number
  totalCreditLimit: number
  totalUtilization: number
  monthlyInterestEstimate: number
  highestEverDebt: number
  cards: DebtCard[]
}

interface SimulationPayment {
  cardId: string
  cardName: string
  payment: number
  interestCharged: number
  principalPaid: number
  remainingBalance: number
}

interface SimulationMonth {
  month: string
  totalBalance: number
  payments: SimulationPayment[]
}

interface SimulationResponse {
  strategy: DebtStrategy
  monthlyPayment: number
  totalMonths: number
  payoffDate: string
  totalInterestPaid: number
  totalPaid: number
  timeline: SimulationMonth[]
}

interface CompareResponse {
  monthlyPayment: number
  avalanche: {
    totalMonths: number
    payoffDate: string
    totalInterestPaid: number
    totalPaid: number
  }
  snowball: {
    totalMonths: number
    payoffDate: string
    totalInterestPaid: number
    totalPaid: number
  }
  interestSaved: number
  timeDifference: number
  recommendation: DebtStrategy
}

interface PulseResponse {
  pulse: number
}

interface RequiredPaymentResponse {
  strategy: DebtStrategy
  targetMonth: string
  requiredMonthlyPayment: number
  projectedPayoffDate: string
  feasible: boolean
}

const overview = ref<DebtOverview | null>(null)
const overviewLoading = ref(true)
const overviewError = ref('')

const strategy = ref<DebtStrategy>('avalanche')
const simulatorMode = ref<SimulatorMode>('payment')
const monthlyPayment = ref(0)
const targetMonth = ref(getMonthKeyFromNow(12))
const avalancheSimulation = ref<SimulationResponse | null>(null)
const snowballSimulation = ref<SimulationResponse | null>(null)
const comparison = ref<CompareResponse | null>(null)
const requiredPayment = ref<RequiredPaymentResponse | null>(null)
const pulse = ref<number | null>(null)
const simulatorLoading = ref(false)
const simulatorError = ref('')
const plannerLoading = ref(false)
const plannerError = ref('')
const simulationReady = ref(false)
const expandedCardIds = ref<string[]>([])

const earliestTargetMonth = getMonthKeyFromNow(1)
const latestTargetMonth = getMonthKeyFromNow(360)
const minTargetDate = parseDate(`${earliestTargetMonth}-01`)
const maxTargetDate = parseDate(`${latestTargetMonth}-01`)

let simulationDebounceHandle: ReturnType<typeof setTimeout> | null = null
let plannerDebounceHandle: ReturnType<typeof setTimeout> | null = null

const hasCards = computed(() => (overview.value?.cards.length ?? 0) > 0)

const minimumPayment = computed(() => overview.value?.totalMinPayment ?? 0)
const extraPayment = computed(() => Math.max(0, monthlyPayment.value - minimumPayment.value))
const affordableExtra = computed(() => Math.max(0, pulse.value ?? 0))
const affordabilityGap = computed(() => Math.max(0, extraPayment.value - affordableExtra.value))
const showAffordabilityWarning = computed(() => pulse.value != null && affordabilityGap.value > 0)
const affordablePayment = computed(() => minimumPayment.value + affordableExtra.value)

const dailyInterestTotal = computed(() =>
  (overview.value?.cards ?? []).reduce((sum, card) => sum + card.dailyInterest, 0),
)

const selectedSimulation = computed(() =>
  strategy.value === 'avalanche' ? avalancheSimulation.value : snowballSimulation.value,
)
const targetDateValue = computed<DateValue>({
  get: () => parseDate(`${targetMonth.value}-01`),
  set: (value) => {
    const [year, month] = value.toString().split('-')
    if (year && month) {
      targetMonth.value = `${year}-${month}`
    }
  },
})

const comparisonSummary = computed(() => {
  const result = comparison.value
  if (!result) return ''

  const interestDelta = Math.abs(result.interestSaved)
  const monthDelta = Math.abs(result.timeDifference)
  if (interestDelta === 0 && monthDelta === 0) {
    return 'Avalanche and Snowball perform the same for this payment.'
  }

  const winner = result.recommendation === 'avalanche' ? 'Avalanche' : 'Snowball'
  const loser = winner === 'Avalanche' ? 'Snowball' : 'Avalanche'
  const outcomes: string[] = []

  if (interestDelta > 0) {
    outcomes.push(`saves ${formatMoney(interestDelta)} in interest`)
  }
  if (monthDelta > 0) {
    outcomes.push(`pays off debt ${monthDelta} month${monthDelta === 1 ? '' : 's'} faster`)
  }

  if (outcomes.length === 1) {
    return `${winner} ${outcomes[0]} vs ${loser}.`
  }

  return `${winner} ${outcomes[0]} and ${outcomes[1]} vs ${loser}.`
})

const paymentOrder = computed(() =>
  (selectedSimulation.value?.timeline[0]?.payments ?? [])
    .filter(payment => payment.payment > 0)
    .sort((a, b) => b.payment - a.payment),
)

const monthlyPrincipalPace = computed(() =>
  (selectedSimulation.value?.timeline[0]?.payments ?? [])
    .reduce((sum, payment) => sum + Math.max(0, payment.principalPaid), 0),
)

const timelinePreview = computed(() => {
  const timeline = selectedSimulation.value?.timeline ?? []
  if (timeline.length === 0) return []

  const baseline = Math.max(1, overview.value?.totalDebt ?? timeline[0].totalBalance)
  return timeline.slice(0, 12).map((entry, index) => {
    const previousBalance = index === 0 ? baseline : timeline[index - 1]?.totalBalance ?? baseline
    const paidThisMonth = Math.max(0, previousBalance - entry.totalBalance)
    const progress = Math.min(100, Math.max(0, ((baseline - entry.totalBalance) / baseline) * 100))

    return {
      month: entry.month,
      totalBalance: entry.totalBalance,
      paidThisMonth,
      progress,
    }
  })
})

const chartData = computed(() => {
  const avalancheTimeline = avalancheSimulation.value?.timeline ?? []
  const snowballTimeline = snowballSimulation.value?.timeline ?? []
  const maxLength = Math.max(avalancheTimeline.length, snowballTimeline.length)
  if (maxLength === 0) return null

  const labels = Array.from({ length: maxLength }, (_, index) =>
    formatMonthLabel(avalancheTimeline[index]?.month ?? snowballTimeline[index]?.month ?? ''),
  )

  return {
    labels,
    datasets: [
      {
        label: 'Avalanche',
        data: Array.from({ length: maxLength }, (_, index) => avalancheTimeline[index]?.totalBalance ?? null),
        borderColor: '#0f766e',
        backgroundColor: 'rgba(15, 118, 110, 0.12)',
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.25,
        fill: false,
      },
      {
        label: 'Snowball',
        data: Array.from({ length: maxLength }, (_, index) => snowballTimeline[index]?.totalBalance ?? null),
        borderColor: '#d97706',
        backgroundColor: 'rgba(217, 119, 6, 0.12)',
        borderWidth: 2,
        borderDash: [7, 5],
        pointRadius: 0,
        tension: 0.25,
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
        label: (context: { dataset: { label?: string }, parsed: { y: number } }) => {
          const label = context.dataset.label ?? ''
          return `${label}: ${formatMoney(context.parsed.y)}`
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

function formatMonthLabel(month: string) {
  if (!month) return ''
  const [year, monthNumber] = month.split('-').map(Number)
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

function clampPayment(value: number) {
  if (!Number.isFinite(value)) return minimumPayment.value
  return Math.max(minimumPayment.value, value)
}

function toggleCard(cardId: string) {
  expandedCardIds.value = expandedCardIds.value.includes(cardId)
    ? expandedCardIds.value.filter(id => id !== cardId)
    : [...expandedCardIds.value, cardId]
}

function useAffordablePayment() {
  monthlyPayment.value = clampPayment(affordablePayment.value)
}

function useMinimumPayment() {
  monthlyPayment.value = minimumPayment.value
}

function scheduleSimulation() {
  if (simulationDebounceHandle) {
    clearTimeout(simulationDebounceHandle)
  }
  simulationDebounceHandle = setTimeout(() => {
    runSimulation()
  }, 300)
}

function scheduleRequiredPayment() {
  if (plannerDebounceHandle) {
    clearTimeout(plannerDebounceHandle)
  }
  plannerDebounceHandle = setTimeout(() => {
    runRequiredPaymentPlanner()
  }, 300)
}

async function loadOverview() {
  overviewLoading.value = true
  overviewError.value = ''
  try {
    const [overviewResponse, pulseResponse] = await Promise.all([
      $fetch<DebtOverview>('/api/debt/overview'),
      $fetch<PulseResponse>('/api/pulse').catch(() => null),
    ])

    overview.value = overviewResponse
    pulse.value = pulseResponse?.pulse ?? null
    monthlyPayment.value = overviewResponse.totalMinPayment
    requiredPayment.value = null
    simulationReady.value = true
    if (overviewResponse.cards.length > 0 && overviewResponse.totalDebt > 0) {
      if (simulatorMode.value === 'targetDate') {
        await runRequiredPaymentPlanner()
      }
      await runSimulation()
    }
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    overviewError.value = e?.data?.statusMessage ?? 'Failed to load debt overview.'
  } finally {
    overviewLoading.value = false
  }
}

async function runRequiredPaymentPlanner() {
  if (!overview.value || !hasCards.value || overview.value.totalDebt <= 0) return
  if (!targetMonth.value) return

  plannerLoading.value = true
  plannerError.value = ''

  try {
    const planned = await $fetch<RequiredPaymentResponse>('/api/debt/required-payment', {
      params: {
        targetMonth: targetMonth.value,
        strategy: strategy.value,
      },
    })

    requiredPayment.value = planned
    monthlyPayment.value = clampPayment(planned.requiredMonthlyPayment)
  } catch (error: unknown) {
    requiredPayment.value = null
    const e = error as { data?: { statusMessage?: string } }
    plannerError.value = e?.data?.statusMessage ?? 'Failed to calculate payment for target month.'
  } finally {
    plannerLoading.value = false
  }
}

async function runSimulation() {
  if (!overview.value || !hasCards.value || overview.value.totalDebt <= 0) return

  simulatorLoading.value = true
  simulatorError.value = ''

  const clampedPayment = clampPayment(monthlyPayment.value)
  monthlyPayment.value = clampedPayment

  try {
    const [avalanche, snowball, compare] = await Promise.all([
      $fetch<SimulationResponse>('/api/debt/simulate', {
        method: 'POST',
        body: { monthlyPayment: clampedPayment, strategy: 'avalanche' },
      }),
      $fetch<SimulationResponse>('/api/debt/simulate', {
        method: 'POST',
        body: { monthlyPayment: clampedPayment, strategy: 'snowball' },
      }),
      $fetch<CompareResponse>('/api/debt/compare', {
        params: { monthlyPayment: clampedPayment },
      }),
    ])

    avalancheSimulation.value = avalanche
    snowballSimulation.value = snowball
    comparison.value = compare
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    simulatorError.value = e?.data?.statusMessage ?? 'Failed to run payoff simulation.'
  } finally {
    simulatorLoading.value = false
  }
}

watch(monthlyPayment, () => {
  if (!simulationReady.value) return
  scheduleSimulation()
})

watch(strategy, () => {
  if (!simulationReady.value) return
  if (simulatorMode.value === 'targetDate') {
    scheduleRequiredPayment()
    return
  }
  scheduleSimulation()
})

watch([simulatorMode, targetMonth], ([mode]) => {
  if (!simulationReady.value || mode !== 'targetDate') return
  scheduleRequiredPayment()
})

onMounted(() => {
  loadOverview()
})

onBeforeUnmount(() => {
  if (simulationDebounceHandle) {
    clearTimeout(simulationDebounceHandle)
  }
  if (plannerDebounceHandle) {
    clearTimeout(plannerDebounceHandle)
  }
})
</script>

<template>
  <div class="bp-page-shell bp-page-shell--wide space-y-6">
    <div class="flex items-center justify-between gap-3">
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">Debt Command Center</h1>
      <UButton
        icon="i-heroicons-arrow-path"
        variant="outline"
        color="neutral"
        :loading="overviewLoading"
        @click="loadOverview"
      >
        Refresh
      </UButton>
    </div>

    <UAlert v-if="overviewError" color="error" :description="overviewError" />

    <div v-if="overviewLoading" class="space-y-3">
      <div class="h-24 rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
      <div class="h-40 rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
    </div>

    <template v-else-if="overview">
      <div v-if="!hasCards" class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 text-center">
        <UIcon name="i-heroicons-credit-card" class="w-12 h-12 text-gray-300 dark:text-gray-700 mx-auto mb-3" />
        <p class="text-lg font-semibold text-gray-900 dark:text-white">No credit cards tracked yet</p>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Add a credit card account to start tracking debt.</p>
        <UButton class="mt-4" to="/settings" icon="i-heroicons-plus">
          Add credit card
        </UButton>
      </div>

      <template v-else>
        <section class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5">
          <p class="text-lg font-semibold text-gray-900 dark:text-white">
            You owe {{ formatMoney(overview.totalDebt) }} across {{ overview.cards.length }} card{{ overview.cards.length === 1 ? '' : 's' }}
          </p>
          <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">
            Minimum payments: {{ formatMoney(overview.totalMinPayment) }}/mo
            • Interest accruing: {{ formatMoney(overview.monthlyInterestEstimate) }}/mo
          </p>

          <div v-if="overview.totalCreditLimit > 0" class="mt-4">
            <div class="flex items-center justify-between text-sm mb-1">
              <span class="text-gray-600 dark:text-gray-300">Total utilization</span>
              <span class="font-medium text-gray-900 dark:text-white">{{ overview.totalUtilization.toFixed(1) }}%</span>
            </div>
            <div class="h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
              <div
                class="h-full transition-all duration-500"
                :class="overview.totalUtilization >= 80 ? 'bg-red-500' : (overview.totalUtilization >= 50 ? 'bg-amber-500' : 'bg-emerald-500')"
                :style="{ width: `${Math.min(100, overview.totalUtilization)}%` }"
              />
            </div>
          </div>
        </section>

        <section class="grid gap-3 sm:grid-cols-2">
          <article
            v-for="card in overview.cards"
            :key="card.id"
            class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4"
          >
            <button class="w-full text-left" @click="toggleCard(card.id)">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <p class="font-semibold text-gray-900 dark:text-white">{{ card.name }}</p>
                  <p class="text-sm text-gray-500 dark:text-gray-400">
                    APR {{ card.interestRate.toFixed(2) }}% • Balance {{ formatMoney(card.balance) }}
                  </p>
                </div>
                <UIcon
                  :name="expandedCardIds.includes(card.id) ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'"
                  class="w-5 h-5 text-gray-400"
                />
              </div>
            </button>

            <div v-if="card.creditLimit && card.utilization != null" class="mt-3">
              <div class="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">
                <span>Utilization</span>
                <span>{{ card.utilization.toFixed(1) }}%</span>
              </div>
              <div class="h-1.5 rounded bg-gray-100 dark:bg-gray-800 overflow-hidden">
                <div
                  class="h-full bg-amber-500"
                  :style="{ width: `${Math.min(100, card.utilization)}%` }"
                />
              </div>
            </div>

            <div v-if="expandedCardIds.includes(card.id)" class="mt-3 space-y-1 text-sm text-gray-600 dark:text-gray-300">
              <p>Monthly interest: <span class="font-medium text-gray-900 dark:text-white">{{ formatMoney(card.monthlyInterest, 2) }}</span></p>
              <p>Minimum payment: <span class="font-medium text-gray-900 dark:text-white">{{ formatMoney(card.minimumPayment, 2) }}</span></p>
              <p v-if="card.creditLimit != null">Credit limit: <span class="font-medium text-gray-900 dark:text-white">{{ formatMoney(card.creditLimit) }}</span></p>
            </div>
          </article>
        </section>

        <DebtInterestTicker :daily-interest="dailyInterestTotal" />

        <section class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Payoff Simulator</h2>
            <div class="flex flex-wrap items-center gap-2">
              <div class="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 p-1">
                <button
                  class="px-3 py-1.5 text-sm rounded-md transition-colors"
                  :class="strategy === 'avalanche'
                    ? 'bg-primary-500 text-white'
                    : 'text-gray-600 dark:text-gray-300'"
                  @click="strategy = 'avalanche'"
                >
                  Avalanche
                </button>
                <button
                  class="px-3 py-1.5 text-sm rounded-md transition-colors"
                  :class="strategy === 'snowball'
                    ? 'bg-primary-500 text-white'
                    : 'text-gray-600 dark:text-gray-300'"
                  @click="strategy = 'snowball'"
                >
                  Snowball
                </button>
              </div>

              <div class="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 p-1">
                <button
                  class="px-3 py-1.5 text-sm rounded-md transition-colors"
                  :class="simulatorMode === 'payment'
                    ? 'bg-amber-600 text-white'
                    : 'text-gray-600 dark:text-gray-300'"
                  @click="simulatorMode = 'payment'"
                >
                  Payment
                </button>
                <button
                  class="px-3 py-1.5 text-sm rounded-md transition-colors"
                  :class="simulatorMode === 'targetDate'
                    ? 'bg-amber-600 text-white'
                    : 'text-gray-600 dark:text-gray-300'"
                  @click="simulatorMode = 'targetDate'"
                >
                  Goal date
                </button>
              </div>
            </div>
          </div>

          <div v-if="simulatorMode === 'payment'" class="space-y-2">
            <div class="flex items-center justify-between text-sm text-gray-600 dark:text-gray-300 mb-2">
              <span>Monthly payment</span>
              <span class="font-semibold text-gray-900 dark:text-white">{{ formatMoney(monthlyPayment) }}</span>
            </div>
            <div class="mt-2 flex items-center gap-2">
              <UInput
                v-model.lazy.number="monthlyPayment"
                type="number"
                :min="minimumPayment"
                step="10"
                class="max-w-36"
              />
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Min {{ formatMoney(minimumPayment) }} • no hard max
              </p>
            </div>
          </div>

          <div v-else class="space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <UPopover>
                <UButton
                  color="neutral"
                  variant="outline"
                  icon="i-heroicons-calendar-days"
                  class="min-w-44 justify-start"
                >
                  {{ formatMonthLabel(targetMonth) }}
                </UButton>
                <template #content="{ close }">
                  <UCalendar
                    v-model="targetDateValue"
                    :min-value="minTargetDate"
                    :max-value="maxTargetDate"
                    month-controls
                    year-controls
                    @update:model-value="close()"
                  />
                </template>
              </UPopover>
              <UButton
                size="sm"
                variant="soft"
                color="neutral"
                :loading="plannerLoading"
                @click="runRequiredPaymentPlanner"
              >
                Recalculate
              </UButton>
            </div>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              Pick a target debt-free month between {{ formatMonthLabel(earliestTargetMonth) }} and {{ formatMonthLabel(latestTargetMonth) }}.
            </p>
            <p v-if="requiredPayment" class="text-sm text-gray-700 dark:text-gray-200">
              Required monthly payment: <span class="font-semibold">{{ formatMoney(requiredPayment.requiredMonthlyPayment) }}</span>
              (projects payoff by {{ formatMonthLabel(requiredPayment.projectedPayoffDate) }})
            </p>
          </div>

          <div
            v-if="showAffordabilityWarning"
            class="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3 space-y-2"
          >
            <p class="text-sm text-amber-900 dark:text-amber-100">
              This payment is {{ formatMoney(affordabilityGap) }} above your available Pulse after minimum debt payments.
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <UButton size="xs" color="warning" variant="soft" @click="useAffordablePayment">
                Set to affordable ({{ formatMoney(affordablePayment) }})
              </UButton>
              <UButton size="xs" color="neutral" variant="ghost" @click="useMinimumPayment">
                Back to minimum
              </UButton>
            </div>
          </div>

          <UAlert v-if="plannerError" color="warning" :description="plannerError" />
          <UAlert v-if="simulatorError" color="error" :description="simulatorError" />

          <div v-if="selectedSimulation" class="grid gap-3 sm:grid-cols-3">
            <div class="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <p class="text-xs text-gray-500 dark:text-gray-400">Debt-free by</p>
              <p class="text-base font-semibold text-gray-900 dark:text-white">
                {{ formatMonthLabel(selectedSimulation.payoffDate) }} ({{ selectedSimulation.totalMonths }} months)
              </p>
            </div>
            <div class="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <p class="text-xs text-gray-500 dark:text-gray-400">Total interest paid</p>
              <p class="text-base font-semibold text-gray-900 dark:text-white">{{ formatMoney(selectedSimulation.totalInterestPaid) }}</p>
            </div>
            <div class="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
              <p class="text-xs text-gray-500 dark:text-gray-400">Total paid</p>
              <p class="text-base font-semibold text-gray-900 dark:text-white">{{ formatMoney(selectedSimulation.totalPaid) }}</p>
            </div>
          </div>

          <div v-if="comparison" class="rounded-lg border border-primary-200 dark:border-primary-900 bg-primary-50/70 dark:bg-primary-950/20 p-3 text-sm">
            <p class="text-gray-800 dark:text-gray-100">
              {{ comparisonSummary }}
            </p>
          </div>

          <div v-if="paymentOrder.length > 0">
            <p class="text-sm font-medium text-gray-900 dark:text-white">Payment order this month</p>
            <ul class="mt-2 space-y-1 text-sm text-gray-600 dark:text-gray-300">
              <li v-for="payment in paymentOrder" :key="payment.cardId">
                {{ payment.cardName }}: {{ formatMoney(payment.payment, 2) }}
              </li>
            </ul>
          </div>

          <div class="rounded-lg border border-gray-200 dark:border-gray-800 p-3">
            <div class="h-60">
              <Line v-if="chartData" :data="chartData" :options="chartOptions" />
              <div v-else class="h-full flex items-center justify-center text-sm text-gray-500 dark:text-gray-400">
                Run a simulation to see timeline.
              </div>
            </div>
          </div>

          <div v-if="timelinePreview.length" class="border-t border-stone-200/80 dark:border-[#3b2f26] pt-4 space-y-3">
            <div class="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p class="text-sm font-semibold text-stone-900 dark:text-amber-50">12-Month Payoff Runway</p>
                <p class="text-xs text-stone-500 dark:text-amber-200/70">
                  Balance trend after each monthly payment.
                </p>
              </div>
              <p class="text-xs font-medium text-stone-500 dark:text-amber-200/70">
                {{ formatMoney(timelinePreview[timelinePreview.length - 1].totalBalance) }} projected after {{ timelinePreview.length }} month{{ timelinePreview.length === 1 ? '' : 's' }}
              </p>
            </div>

            <ol class="grid gap-2 sm:grid-cols-2">
              <li
                v-for="month in timelinePreview"
                :key="month.month"
                class="relative overflow-hidden rounded-xl border border-stone-200/80 dark:border-[#3b2f26] bg-stone-50/80 dark:bg-[#241d18] p-3 transition-colors duration-300 hover:border-[#c9956a]/60"
              >
                <span class="absolute inset-y-0 left-0 w-1 bg-[#c9956a]/70" />
                <div class="pl-2 space-y-2">
                  <div class="flex items-start justify-between gap-3">
                    <p class="text-[11px] uppercase tracking-[0.18em] text-stone-500 dark:text-amber-200/70">
                      {{ formatMonthLabel(month.month) }}
                    </p>
                    <p class="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      -{{ formatMoney(month.paidThisMonth) }}
                    </p>
                  </div>
                  <p class="text-sm font-semibold text-stone-900 dark:text-amber-50">
                    {{ formatMoney(month.totalBalance) }} remaining
                  </p>
                  <div class="h-1.5 rounded-full bg-stone-200 dark:bg-[#3a3028] overflow-hidden">
                    <div
                      class="h-full rounded-full bg-[#a07850] transition-all duration-500"
                      :style="{ width: `${month.progress}%` }"
                    />
                  </div>
                </div>
              </li>
            </ol>
          </div>

          <div v-if="simulatorLoading" class="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <UIcon name="i-heroicons-arrow-path" class="w-4 h-4 animate-spin" />
            Recomputing payoff timeline...
          </div>
        </section>

        <DebtMilestones
          :total-debt="overview.totalDebt"
          :highest-ever-debt="overview.highestEverDebt"
          :monthly-principal-pace="monthlyPrincipalPace"
        />
      </template>
    </template>
  </div>
</template>
