<script setup lang="ts">
import { Line } from 'vue-chartjs'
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

definePageMeta({ middleware: 'auth', layout: 'default' })

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler)

type DebtStrategy = 'avalanche' | 'snowball'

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

const overview = ref<DebtOverview | null>(null)
const overviewLoading = ref(true)
const overviewError = ref('')

const strategy = ref<DebtStrategy>('avalanche')
const monthlyPayment = ref(0)
const avalancheSimulation = ref<SimulationResponse | null>(null)
const snowballSimulation = ref<SimulationResponse | null>(null)
const comparison = ref<CompareResponse | null>(null)
const simulatorLoading = ref(false)
const simulatorError = ref('')
const simulationReady = ref(false)
const expandedCardIds = ref<string[]>([])

let debounceHandle: ReturnType<typeof setTimeout> | null = null

const hasCards = computed(() => (overview.value?.cards.length ?? 0) > 0)

const minimumPayment = computed(() => overview.value?.totalMinPayment ?? 0)
const maximumPayment = computed(() => {
  const totalDebt = overview.value?.totalDebt ?? 0
  const minPayment = minimumPayment.value
  if (totalDebt <= 0) return minPayment
  const cap = minPayment * 3
  return Math.max(minPayment, Math.min(cap, totalDebt))
})

const dailyInterestTotal = computed(() =>
  (overview.value?.cards ?? []).reduce((sum, card) => sum + card.dailyInterest, 0),
)

const selectedSimulation = computed(() =>
  strategy.value === 'avalanche' ? avalancheSimulation.value : snowballSimulation.value,
)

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

function clampPayment(value: number) {
  if (!Number.isFinite(value)) return minimumPayment.value
  return Math.min(maximumPayment.value, Math.max(minimumPayment.value, value))
}

function toggleCard(cardId: string) {
  expandedCardIds.value = expandedCardIds.value.includes(cardId)
    ? expandedCardIds.value.filter(id => id !== cardId)
    : [...expandedCardIds.value, cardId]
}

async function loadOverview() {
  overviewLoading.value = true
  overviewError.value = ''
  try {
    overview.value = await $fetch<DebtOverview>('/api/debt/overview')
    monthlyPayment.value = overview.value.totalMinPayment
    simulationReady.value = true
    if (overview.value.cards.length > 0 && overview.value.totalDebt > 0) {
      await runSimulation()
    }
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    overviewError.value = e?.data?.statusMessage ?? 'Failed to load debt overview.'
  } finally {
    overviewLoading.value = false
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

watch([strategy, monthlyPayment], () => {
  if (!simulationReady.value) return
  if (debounceHandle) {
    clearTimeout(debounceHandle)
  }
  debounceHandle = setTimeout(() => {
    runSimulation()
  }, 300)
})

onMounted(() => {
  loadOverview()
})

onBeforeUnmount(() => {
  if (debounceHandle) {
    clearTimeout(debounceHandle)
  }
})
</script>

<template>
  <div class="max-w-6xl mx-auto space-y-6">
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
          </div>

          <div>
            <div class="flex items-center justify-between text-sm text-gray-600 dark:text-gray-300 mb-2">
              <span>Monthly payment</span>
              <span class="font-semibold text-gray-900 dark:text-white">{{ formatMoney(monthlyPayment) }}</span>
            </div>
            <input
              v-model.number="monthlyPayment"
              type="range"
              class="w-full"
              :min="minimumPayment"
              :max="maximumPayment"
              step="10"
            >
            <div class="mt-2 flex items-center gap-2">
              <UInput
                v-model.number="monthlyPayment"
                type="number"
                :min="minimumPayment"
                :max="maximumPayment"
                step="10"
                class="max-w-36"
              />
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Min {{ formatMoney(minimumPayment) }} • Max {{ formatMoney(maximumPayment) }}
              </p>
            </div>
          </div>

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

          <div v-if="selectedSimulation?.timeline.length" class="space-y-1 text-xs text-gray-500 dark:text-gray-400 max-h-36 overflow-y-auto border-t border-gray-100 dark:border-gray-800 pt-3">
            <p
              v-for="month in selectedSimulation.timeline.slice(0, 12)"
              :key="month.month"
            >
              {{ formatMonthLabel(month.month) }}: {{ formatMoney(month.totalBalance) }} remaining
            </p>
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
