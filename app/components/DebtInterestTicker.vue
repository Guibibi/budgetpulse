<script setup lang="ts">
const { dailyInterest } = defineProps<{
  dailyInterest: number
}>()

const accumulatedInterest = ref(0)
const rafId = ref<number | null>(null)
const lastFrameTime = ref<number | null>(null)

const perSecondRate = computed(() => Math.max(0, dailyInterest) / 86400)
const hourlyRate = computed(() => Math.max(0, dailyInterest) / 24)
const monthlyRate = computed(() => (Math.max(0, dailyInterest) * 365) / 12)

function formatCurrency(value: number, digits = 2) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

function formatRate(value: number) {
  return value < 0.01 ? formatCurrency(value, 4) : formatCurrency(value, 2)
}

function stopTicker() {
  if (rafId.value != null) {
    cancelAnimationFrame(rafId.value)
    rafId.value = null
  }
  lastFrameTime.value = null
}

function tick(timestamp: number) {
  if (lastFrameTime.value == null) {
    lastFrameTime.value = timestamp
  } else {
    const elapsedSeconds = (timestamp - lastFrameTime.value) / 1000
    accumulatedInterest.value += perSecondRate.value * elapsedSeconds
    lastFrameTime.value = timestamp
  }

  rafId.value = requestAnimationFrame(tick)
}

function startTicker() {
  if (document.hidden || rafId.value != null || perSecondRate.value <= 0) return
  rafId.value = requestAnimationFrame(tick)
}

function handleVisibilityChange() {
  if (document.hidden) {
    stopTicker()
    return
  }
  startTicker()
}

watch(perSecondRate, () => {
  stopTicker()
  accumulatedInterest.value = 0
  startTicker()
})

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  startTicker()
})

onBeforeUnmount(() => {
  stopTicker()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<template>
  <div class="rounded-lg border border-amber-800/70 bg-amber-950/20 p-3">
    <p class="text-sm font-medium text-amber-100">
      Interest accumulating:
      <span class="font-mono text-base tabular-nums">{{ formatCurrency(accumulatedInterest, 4) }}</span>
    </p>
    <p class="mt-0.5 text-xs text-amber-200/90">
      {{ formatRate(hourlyRate) }}/hour • {{ formatRate(dailyInterest) }}/day • {{ formatRate(monthlyRate) }}/month
    </p>
  </div>
</template>
