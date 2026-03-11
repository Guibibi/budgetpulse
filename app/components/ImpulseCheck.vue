<script setup lang="ts">
import { buildGroupedLeafCategoryItems } from '../utils/categories'
import { useImpulse } from '../composables/useImpulse'

interface CategoryOption {
  id: string
  name: string
  parentId?: string | null
  isAssignable?: boolean
}

const {
  open,
  amount,
  description,
  categoryId,
  result,
  checking,
  check,
  close,
} = useImpulse()

const amountInputRef = ref<HTMLElement | null>(null)

const { data: categoriesData } = useFetch<CategoryOption[]>('/api/categories')

const categoryOptions = computed(() =>
  buildGroupedLeafCategoryItems(categoriesData.value ?? [], {
    emptyOption: { label: 'No category selected', value: '__none__' },
  }),
)

const selectedCategoryValue = computed({
  get: () => categoryId.value ?? '__none__',
  set: (value: string) => {
    categoryId.value = value === '__none__' ? null : value
  },
})

const verdictMeta = computed(() => {
  if (!result.value) return null

  switch (result.value.verdict) {
    case 'go_for_it':
      return { symbol: '✦', colorClass: 'text-emerald-300', railClass: 'var(--color-emerald-400)' }
    case 'think_twice':
      return { symbol: '⚠', colorClass: 'text-amber-300', railClass: 'var(--color-amber-400)' }
    case 'tight':
      return { symbol: '◈', colorClass: 'text-orange-300', railClass: 'var(--color-orange-400)' }
    default:
      return { symbol: '✕', colorClass: 'text-red-300', railClass: 'var(--color-red-400)' }
  }
})

const budgetProgress = computed(() => {
  const raw = result.value?.details.budgetUsedPercent
  if (raw == null) return 0
  return Math.max(0, Math.min(raw, 100))
})

const canCheck = computed(() => Boolean(amount.value && amount.value > 0))

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

watch(
  () => open.value,
  async (isOpen) => {
    if (!isOpen) {
      return
    }

    await nextTick()
    const root = amountInputRef.value
    const input = root?.querySelector('input') as HTMLInputElement | null
    input?.focus()
  },
)
</script>

<template>
  <UModal v-model:open="open" title="Impulse Check" class="bp-modal-form" @update:open="value => (!value ? close() : null)">
    <template #body>
      <div class="space-y-4">
        <p class="text-sm text-gray-400">
          Quick reality check. No judgment, just your current numbers.
        </p>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <UFormField label="How much does it cost?" required>
            <div ref="amountInputRef" class="impulse-input-wrap">
              <UInput
                v-model.number="amount"
                type="number"
                min="0.01"
                step="0.01"
                placeholder="0.00"
              >
                <template #leading>
                  <span class="text-xs text-gray-400">$</span>
                </template>
              </UInput>
            </div>
          </UFormField>

          <UFormField label="Budget category (optional)">
            <USelect
              v-model="selectedCategoryValue"
              :items="categoryOptions"
            />
          </UFormField>
        </div>

        <UFormField label="What is it? (optional)">
          <UInput
            v-model="description"
            placeholder="e.g. new headphones"
          />
        </UFormField>

        <div class="flex justify-end">
          <UButton
            icon="i-heroicons-sparkles"
            :loading="checking"
            :disabled="!canCheck"
            @click="check"
          >
            Check it
          </UButton>
        </div>

        <div class="impulse-result" :data-open="Boolean(result)">
          <div class="impulse-result-inner">
            <div
              v-if="result && verdictMeta"
              class="space-y-3 rounded-xl border border-gray-700/70 bg-gray-900/70 p-4"
              :style="{ borderLeft: `2px solid ${verdictMeta.railClass}` }"
            >
              <div class="flex items-start gap-2">
                <span class="mt-[1px] text-base" :class="verdictMeta.colorClass">{{ verdictMeta.symbol }}</span>
                <p class="text-sm text-gray-100">
                  {{ result.message }}
                </p>
              </div>

              <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div class="bp-metric-chip !py-2">
                  <p class="bp-metric-label">Pulse Before</p>
                  <p class="bp-metric-value text-gray-100">{{ formatMoney(result.pulseNow) }}</p>
                </div>
                <div class="bp-metric-chip !py-2">
                  <p class="bp-metric-label">Pulse After</p>
                  <p class="bp-metric-value" :class="result.pulseAfter >= 0 ? 'text-emerald-300' : 'text-red-300'">
                    {{ formatMoney(result.pulseAfter) }}
                  </p>
                </div>
              </div>

              <div v-if="result.details.budgetCategoryName" class="space-y-2">
                <p class="text-sm text-gray-300">
                  {{ result.details.budgetCategoryName }}:
                  <span class="font-semibold text-gray-100">
                    {{ formatMoney(result.details.budgetRemaining ?? 0) }} remaining after this
                  </span>
                </p>

                <div class="h-2 overflow-hidden rounded-full bg-gray-800">
                  <div class="h-full bg-amber-400/85 transition-[width] duration-500" :style="{ width: `${budgetProgress}%` }" />
                </div>

                <p v-if="result.details.budgetUsedPercent != null" class="text-xs text-gray-500">
                  {{ Math.round(result.details.budgetUsedPercent) }}% used
                </p>
              </div>

              <p
                v-if="result.details.savingsGoalName && result.details.savingsGoalDaysDelayed != null"
                class="text-sm text-gray-300"
              >
                Savings goal "{{ result.details.savingsGoalName }}" pushed by ~{{ result.details.savingsGoalDaysDelayed }} day{{ result.details.savingsGoalDaysDelayed === 1 ? '' : 's' }}.
              </p>

              <p class="text-sm text-gray-300">
                {{ formatMoney(result.details.monthlyDiscretionarySpent) }} spent on non-essentials this month.
              </p>
            </div>
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.impulse-input-wrap :deep(input) {
  font-variant-numeric: tabular-nums;
}

.impulse-result {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 300ms cubic-bezier(0.22, 1, 0.36, 1);
}

.impulse-result[data-open='true'] {
  grid-template-rows: 1fr;
}

.impulse-result-inner {
  overflow: hidden;
}
</style>
