<script setup lang="ts">
const props = defineProps<{
  pulse: number
  breakdown: {
    checkingBalance: number
    upcomingBills: number
    minDebtPayments: number
    debtCardCount: number
    savingsContributions: number
    savingsBucketCount: number
    pendingTransactions: number
  }
  budgetStatus?: {
    totalBudgeted: number
    totalSpent: number
    percentUsed: number
  }
  loading?: boolean
}>()

const showBreakdown = ref(false)
const animatedPulse = ref(props.pulse)
const pulseUpdated = ref(false)
const prefersReducedMotion = ref(false)

let animationFrameId: number | null = null
let pulseUpdateTimeout: ReturnType<typeof setTimeout> | null = null
let reduceMotionQuery: MediaQueryList | null = null

const breakdownId = 'bp-pulse-breakdown'

const color = computed(() => {
  if (props.pulse >= 500) return 'green'
  if (props.pulse >= 100) return 'yellow'
  return 'red'
})

const colorClasses = computed(() => ({
  green: 'text-emerald-600 dark:text-emerald-400',
  yellow: 'text-amber-500 dark:text-amber-400',
  red: 'text-red-600 dark:text-red-400',
}[color.value]))

const ringClasses = computed(() => ({
  green: 'ring-emerald-200 dark:ring-emerald-800',
  yellow: 'ring-amber-200 dark:ring-amber-800',
  red: 'ring-red-200 dark:ring-red-800',
}[color.value]))

const bgClasses = computed(() => ({
  green: 'bg-emerald-50 dark:bg-emerald-950/30',
  yellow: 'bg-amber-50 dark:bg-amber-950/30',
  red: 'bg-red-50 dark:bg-red-950/30',
}[color.value]))

const isBreakdownOpen = computed(() => showBreakdown.value && !props.loading)

function easeOutQuint(value: number) {
  return 1 - (1 - value) ** 5
}

function animatePulseValue(nextValue: number) {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId)
    animationFrameId = null
  }

  if (prefersReducedMotion.value) {
    animatedPulse.value = nextValue
    return
  }

  const startValue = animatedPulse.value
  if (startValue === nextValue) {
    animatedPulse.value = nextValue
    return
  }

  const magnitude = Math.abs(nextValue - startValue)
  const duration = Math.min(820, Math.max(340, 280 + magnitude * 0.6))
  const startTime = performance.now()

  const step = (timestamp: number) => {
    const progress = Math.min((timestamp - startTime) / duration, 1)
    const easedProgress = easeOutQuint(progress)
    animatedPulse.value = Math.round(startValue + (nextValue - startValue) * easedProgress)

    if (progress < 1) {
      animationFrameId = requestAnimationFrame(step)
      return
    }

    animatedPulse.value = nextValue
    animationFrameId = null
  }

  animationFrameId = requestAnimationFrame(step)
}

function toggleBreakdown() {
  if (props.loading) return
  showBreakdown.value = !showBreakdown.value
}

function handleReducedMotionChange(event: MediaQueryListEvent) {
  prefersReducedMotion.value = event.matches

  if (event.matches) {
    if (animationFrameId !== null) {
      cancelAnimationFrame(animationFrameId)
      animationFrameId = null
    }
    animatedPulse.value = props.pulse
  }
}

watch(
  () => props.pulse,
  (nextValue) => {
    animatePulseValue(nextValue)
    pulseUpdated.value = true

    if (pulseUpdateTimeout) {
      clearTimeout(pulseUpdateTimeout)
    }

    pulseUpdateTimeout = setTimeout(() => {
      pulseUpdated.value = false
    }, 360)
  },
  { immediate: true },
)

watch(
  () => props.loading,
  (isLoading) => {
    if (isLoading) {
      showBreakdown.value = false
    }
  },
)

onMounted(() => {
  reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  prefersReducedMotion.value = reduceMotionQuery.matches
  if (prefersReducedMotion.value) {
    animatedPulse.value = props.pulse
  }
  reduceMotionQuery.addEventListener('change', handleReducedMotionChange)
})

onBeforeUnmount(() => {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId)
  }

  if (pulseUpdateTimeout) {
    clearTimeout(pulseUpdateTimeout)
  }

  if (reduceMotionQuery) {
    reduceMotionQuery.removeEventListener('change', handleReducedMotionChange)
  }
})

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value)
}
</script>

<template>
  <div class="bp-pulse-root flex flex-col items-center select-none">
    <button
      type="button"
      class="bp-pulse-toggle flex flex-col items-center"
      :aria-expanded="isBreakdownOpen"
      :aria-controls="breakdownId"
      @click="toggleBreakdown"
    >
      <!-- Pulse circle -->
      <div
        class="bp-pulse-orb relative flex flex-col items-center justify-center w-56 h-56 rounded-full ring-8"
        :class="[ringClasses, bgClasses]"
      >
        <span class="bp-pulse-halo" aria-hidden="true" />
        <p v-if="loading" class="text-4xl font-bold text-gray-300 dark:text-gray-700 animate-pulse">
          $—
        </p>
        <template v-else>
          <p class="text-xs font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-1">
            You can spend
          </p>
          <p class="bp-pulse-value text-4xl font-black leading-none" :class="[colorClasses, { 'bp-pulse-value--updated': pulseUpdated }]">
            {{ formatMoney(animatedPulse) }}
          </p>
          <p class="text-xs font-medium text-gray-400 dark:text-gray-500 mt-2">
            right now
          </p>
        </template>
      </div>

      <!-- Expand hint -->
      <p class="mt-3 text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1">
        <UIcon name="i-heroicons-chevron-down" class="w-3 h-3 bp-pulse-chevron" :class="{ 'bp-pulse-chevron--open': isBreakdownOpen }" />
        {{ isBreakdownOpen ? 'Hide details' : 'See details' }}
      </p>
    </button>

    <!-- Breakdown -->
    <div
      :id="breakdownId"
      class="bp-breakdown-shell w-full max-w-xs"
      :data-open="isBreakdownOpen"
    >
      <div class="bp-breakdown-inner">
        <div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
          <div class="divide-y divide-gray-100 dark:divide-gray-800">
            <div class="flex justify-between items-center px-4 py-3">
              <span class="text-sm text-gray-600 dark:text-gray-400">Checking balance</span>
              <span class="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                +{{ formatMoney(breakdown.checkingBalance) }}
              </span>
            </div>
            <div v-if="breakdown.upcomingBills > 0" class="flex justify-between items-center px-4 py-3">
              <span class="text-sm text-gray-600 dark:text-gray-400">Upcoming bills (14 days)</span>
              <span class="text-sm font-semibold text-red-500">-{{ formatMoney(breakdown.upcomingBills) }}</span>
            </div>
            <div v-if="breakdown.minDebtPayments > 0" class="flex justify-between items-center px-4 py-3 gap-3">
              <div class="min-w-0">
                <span class="text-sm text-gray-600 dark:text-gray-400">Minimum debt payments</span>
                <NuxtLink
                  v-if="breakdown.debtCardCount > 0"
                  to="/debt"
                  class="block text-xs text-primary-600 dark:text-primary-400 hover:underline"
                >
                  across {{ breakdown.debtCardCount }} card{{ breakdown.debtCardCount === 1 ? '' : 's' }}
                </NuxtLink>
              </div>
              <span class="text-sm font-semibold text-red-500">-{{ formatMoney(breakdown.minDebtPayments) }}</span>
            </div>
            <div v-if="breakdown.savingsContributions > 0" class="flex justify-between items-center px-4 py-3 gap-3">
              <div class="min-w-0">
                <span class="text-sm text-gray-600 dark:text-gray-400">Savings goals</span>
                <NuxtLink
                  v-if="breakdown.savingsBucketCount > 0"
                  to="/savings"
                  class="block text-xs text-primary-600 dark:text-primary-400 hover:underline"
                >
                  across {{ breakdown.savingsBucketCount }} goal{{ breakdown.savingsBucketCount === 1 ? '' : 's' }}
                </NuxtLink>
              </div>
              <span class="text-sm font-semibold text-amber-600 dark:text-amber-400">-{{ formatMoney(breakdown.savingsContributions) }}</span>
            </div>
            <div v-if="breakdown.pendingTransactions > 0" class="flex justify-between items-center px-4 py-3">
              <span class="text-sm text-gray-600 dark:text-gray-400">Pending transactions</span>
              <span class="text-sm font-semibold text-orange-500">-{{ formatMoney(breakdown.pendingTransactions) }}</span>
            </div>
            <div v-if="budgetStatus && budgetStatus.totalBudgeted > 0" class="flex justify-between items-center px-4 py-3">
              <span class="text-sm text-gray-600 dark:text-gray-400">
                Monthly budget status
              </span>
              <span class="text-sm font-semibold text-amber-700 dark:text-amber-400">
                {{ Math.round(budgetStatus.percentUsed) }}% used
                ({{ formatMoney(budgetStatus.totalSpent) }} / {{ formatMoney(budgetStatus.totalBudgeted) }})
              </span>
            </div>
            <div class="flex justify-between items-center px-4 py-3 bg-gray-50 dark:bg-gray-800/50">
              <span class="text-sm font-bold text-gray-900 dark:text-white">Your Pulse</span>
              <span class="text-sm font-black" :class="colorClasses">{{ formatMoney(pulse) }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bp-pulse-root {
  --bp-pulse-shadow: color-mix(in oklch, black 82%, var(--color-primary-800));
}

.bp-pulse-toggle {
  border: 0;
  background: transparent;
  cursor: pointer;
}

.bp-pulse-toggle:focus-visible {
  outline: none;
}

.bp-pulse-toggle:focus-visible .bp-pulse-orb {
  box-shadow:
    0 0 0 2px color-mix(in oklch, var(--color-primary-400) 40%, transparent),
    0 18px 38px -28px var(--bp-pulse-shadow);
}

.bp-pulse-orb {
  overflow: hidden;
  transition:
    transform 220ms var(--bp-ease-out-quint),
    box-shadow 220ms var(--bp-ease-out-quint);
  box-shadow: 0 18px 38px -28px var(--bp-pulse-shadow);
}

.bp-pulse-halo {
  position: absolute;
  inset: 0.6rem;
  border-radius: 999px;
  border: 1px solid color-mix(in oklch, var(--color-primary-300) 24%, transparent);
  opacity: 0.65;
  pointer-events: none;
  animation: bp-pulse-halo 2400ms var(--bp-ease-out-quart) infinite;
}

.bp-pulse-value {
  font-variant-numeric: tabular-nums;
  transition:
    transform 220ms var(--bp-ease-out-quint),
    color 220ms var(--bp-ease-out-quint);
}

.bp-pulse-value--updated {
  animation: bp-pulse-value-update 380ms var(--bp-ease-out-expo);
}

.bp-pulse-chevron {
  transition: transform 220ms var(--bp-ease-out-quint);
}

.bp-pulse-chevron--open {
  transform: rotate(180deg);
}

.bp-breakdown-shell {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transform: translateY(-0.35rem);
  transition:
    grid-template-rows 340ms var(--bp-ease-out-quint),
    opacity 220ms var(--bp-ease-out-quart),
    transform 220ms var(--bp-ease-out-quart);
}

.bp-breakdown-shell[data-open='true'] {
  grid-template-rows: 1fr;
  opacity: 1;
  transform: translateY(0);
}

.bp-breakdown-inner {
  overflow: hidden;
  padding-top: 1rem;
}

@media (hover: hover) and (pointer: fine) {
  .bp-pulse-toggle:hover .bp-pulse-orb {
    transform: translateY(-2px) scale(1.01);
  }

  .bp-pulse-toggle:active .bp-pulse-orb {
    transform: scale(0.985);
  }
}

@media (prefers-reduced-motion: reduce) {
  .bp-pulse-halo,
  .bp-pulse-value--updated {
    animation: none;
  }

  .bp-breakdown-shell {
    transition-duration: 1ms;
  }
}

@keyframes bp-pulse-halo {
  0%,
  100% {
    opacity: 0.5;
    transform: scale(1);
  }

  50% {
    opacity: 0.82;
    transform: scale(1.018);
  }
}

@keyframes bp-pulse-value-update {
  0% {
    transform: translateY(0.14rem);
    opacity: 0.65;
  }

  100% {
    transform: translateY(0);
    opacity: 1;
  }
}
</style>
