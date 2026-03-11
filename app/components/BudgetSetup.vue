<script setup lang="ts">
interface CategoryRow {
  id: string
  name: string
  icon: string | null
  budgetAmount: number
  isEssential: boolean
}

interface SuggestionRow {
  categoryId: string
  categoryName: string
  avgMonthlySpend: number
  realisticBudget: number
  stretchBudget: number
  currentBudget: number
  monthsOfData: number
}

const emit = defineEmits<{
  (e: 'complete'): void
}>()

const loading = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const categories = ref<CategoryRow[]>([])
const editedBudgets = ref<Record<string, number>>({})
const editedEssential = ref<Record<string, boolean>>({})
const manuallyEdited = ref<Set<string>>(new Set())

const suggestionMode = ref<'realistic' | 'stretch'>('realistic')
const suggestions = ref<SuggestionRow[]>([])
const suggestionByCategoryId = computed(() => {
  const map = new Map<string, SuggestionRow>()
  for (const suggestion of suggestions.value) {
    map.set(suggestion.categoryId, suggestion)
  }
  return map
})

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(value)
}

const totalBudgeted = computed(() =>
  Object.values(editedBudgets.value).reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0),
)

const rows = computed(() =>
  categories.value.map((category) => ({
    ...category,
    budgetAmount: editedBudgets.value[category.id] ?? 0,
    isEssential: editedEssential.value[category.id] ?? false,
    suggestion: suggestionByCategoryId.value.get(category.id),
  })),
)

function markManual(categoryId: string) {
  manuallyEdited.value.add(categoryId)
}

function applySuggestionMode(mode: 'realistic' | 'stretch') {
  suggestionMode.value = mode
  for (const category of categories.value) {
    const suggestion = suggestionByCategoryId.value.get(category.id)
    if (!suggestion) continue
    if (manuallyEdited.value.has(category.id)) continue

    editedBudgets.value[category.id] = mode === 'realistic'
      ? suggestion.realisticBudget
      : suggestion.stretchBudget
  }
}

async function loadSuggestions() {
  try {
    const result = await $fetch<{ suggestions: SuggestionRow[] }>('/api/budgets/suggestions')
    suggestions.value = result.suggestions ?? []
    applySuggestionMode(suggestionMode.value)
  } catch {
    suggestions.value = []
  }
}

async function loadCategories() {
  loading.value = true
  errorMessage.value = ''

  try {
    const result = await $fetch<CategoryRow[]>('/api/categories')
    categories.value = result

    for (const category of result) {
      editedBudgets.value[category.id] = category.budgetAmount / 100
      editedEssential.value[category.id] = category.isEssential
    }

    await loadSuggestions()
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    errorMessage.value = e?.data?.statusMessage ?? 'Failed to load categories.'
  } finally {
    loading.value = false
  }
}

async function saveAll() {
  if (saving.value) return

  saving.value = true
  errorMessage.value = ''

  try {
    for (const category of categories.value) {
      const nextBudgetDollars = editedBudgets.value[category.id] ?? 0
      const nextBudgetCents = Math.max(0, Math.round(nextBudgetDollars * 100))
      const nextEssential = editedEssential.value[category.id] ?? false

      if (nextBudgetCents === category.budgetAmount && nextEssential === category.isEssential) {
        continue
      }

      await $fetch(`/api/categories/${category.id}`, {
        method: 'PUT',
        body: {
          budgetAmount: nextBudgetCents,
          isEssential: nextEssential,
        },
      })
    }

    emit('complete')
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    errorMessage.value = e?.data?.statusMessage ?? 'Could not save your budget changes. Try again.'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  loadCategories()
})
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h3 class="text-base font-semibold text-gray-100">Monthly Budget Setup</h3>
        <p class="text-sm text-gray-400">
          Set a monthly amount for each category and mark essentials.
        </p>
      </div>
      <div class="text-right">
        <p class="text-xs uppercase tracking-[0.1em] text-gray-500">Total budgeted</p>
        <p class="text-base font-semibold text-gray-100">{{ formatMoney(totalBudgeted) }}</p>
      </div>
    </div>

    <UAlert v-if="errorMessage" color="error" :description="errorMessage" />

      <div v-if="loading" class="space-y-2">
        <div v-for="n in 4" :key="n" class="h-16 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
      </div>

    <template v-else>
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs text-gray-500">Suggestions are based on your recent spending history.</p>
        <div class="flex gap-2">
          <UButton
            size="xs"
            :variant="suggestionMode === 'realistic' ? 'solid' : 'outline'"
            @click="applySuggestionMode('realistic')"
          >
            Realistic
          </UButton>
          <UButton
            size="xs"
            :variant="suggestionMode === 'stretch' ? 'solid' : 'outline'"
            @click="applySuggestionMode('stretch')"
          >
            Stretch
          </UButton>
        </div>
      </div>

      <div
        v-if="rows.length > 0"
        class="rounded-lg border border-gray-800 divide-y divide-gray-800/80"
      >
        <div
          v-for="row in rows"
          :key="row.id"
          class="grid grid-cols-1 items-center gap-2 p-2 md:grid-cols-[1.6fr_1fr_auto]"
        >
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-gray-100">
              <span v-if="row.icon" class="mr-1">{{ row.icon }}</span>{{ row.name }}
            </p>
            <p v-if="row.suggestion" class="text-xs text-gray-500">
              Average spend {{ formatMoney(row.suggestion.avgMonthlySpend) }}
              over {{ row.suggestion.monthsOfData }} month{{ row.suggestion.monthsOfData > 1 ? 's' : '' }}
            </p>
          </div>

          <UInput
            :model-value="row.budgetAmount"
            size="sm"
            type="number"
            step="5"
            min="0"
            @update:model-value="(value) => { editedBudgets[row.id] = Number(value ?? 0); markManual(row.id) }"
          />

          <label class="inline-flex items-center gap-2 text-xs text-gray-300">
            <input
              :checked="row.isEssential"
              type="checkbox"
              class="rounded border-gray-300"
              @change="(event) => { editedEssential[row.id] = (event.target as HTMLInputElement).checked }"
            >
            Essential
          </label>
        </div>
      </div>

      <p v-else class="text-sm text-gray-500">No categories yet. Create categories in Settings first.</p>

      <div class="flex justify-end">
        <UButton size="sm" :loading="saving" @click="saveAll">
          Save Budgets
        </UButton>
      </div>
    </template>
  </div>
</template>
