<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'default', title: 'Savings' })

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

const toast = useToast()

const loading = ref(true)
const errorMessage = ref('')
const buckets = ref<SavingsBucket[]>([])

const createOpen = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = ref({
  name: '',
  icon: '🎯',
  color: '#f59e0b',
  targetAmount: 1000,
  monthlyContribution: 0,
  targetDate: '',
})

const detailOpen = ref(false)
const selectedBucketId = ref<string | null>(null)
const detailLoading = ref(false)
const detailError = ref('')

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
const reorderSaving = ref(false)
const draggedBucketId = ref<string | null>(null)

const statusOptions = [
  { label: 'Active', value: 'active' },
  { label: 'Paused', value: 'paused' },
  { label: 'Completed', value: 'completed' },
]

const milestoneThresholds = [25, 50, 75, 100]

const sortedBuckets = computed(() =>
  [...buckets.value].sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt)),
)

const activeBuckets = computed(() =>
  sortedBuckets.value.filter(bucket => bucket.status !== 'completed'),
)

const completedBuckets = computed(() =>
  sortedBuckets.value.filter(bucket => bucket.status === 'completed'),
)

const hasBuckets = computed(() => buckets.value.length > 0)

const totalSaved = computed(() =>
  buckets.value.reduce((sum, bucket) => sum + bucket.currentAmount, 0),
)

const totalTarget = computed(() =>
  buckets.value.reduce((sum, bucket) => sum + bucket.targetAmount, 0),
)

const totalMonthlyContributions = computed(() =>
  buckets.value
    .filter(bucket => bucket.status === 'active')
    .reduce((sum, bucket) => sum + bucket.monthlyContribution, 0),
)

const overallProgress = computed(() => {
  if (totalTarget.value <= 0) return 0
  return Math.max(0, Math.min(100, (totalSaved.value / totalTarget.value) * 100))
})

const selectedBucket = computed(() =>
  buckets.value.find(bucket => bucket.id === selectedBucketId.value) ?? null,
)

const milestones = computed(() => {
  if (!selectedBucket.value) return []

  return milestoneThresholds.map((threshold) => {
    const targetAmountAtThreshold = selectedBucket.value.targetAmount * (threshold / 100)
    const remaining = Math.max(0, targetAmountAtThreshold - selectedBucket.value.currentAmount)

    return {
      threshold,
      achieved: selectedBucket.value.progress >= threshold,
      remaining,
    }
  })
})

const nextMilestone = computed(() =>
  milestones.value.find(milestone => !milestone.achieved) ?? null,
)

const nextMilestoneMessage = computed(() => {
  if (!nextMilestone.value) return "You saved it. What's next?"

  const labels: Record<number, string> = {
    25: 'Great start!',
    50: 'Halfway there!',
    75: 'Final stretch!',
    100: 'Finish line ahead!',
  }

  return `${labels[nextMilestone.value.threshold]} Just ${formatMoney(nextMilestone.value.remaining)} to go.`
})

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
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

function resetCreateForm() {
  createForm.value = {
    name: '',
    icon: '🎯',
    color: '#f59e0b',
    targetAmount: 1000,
    monthlyContribution: 0,
    targetDate: '',
  }
}

async function loadBuckets() {
  loading.value = true
  errorMessage.value = ''

  try {
    buckets.value = await $fetch<SavingsBucket[]>('/api/savings')

    if (selectedBucketId.value && !buckets.value.some(bucket => bucket.id === selectedBucketId.value)) {
      selectedBucketId.value = null
      detailOpen.value = false
    }
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    errorMessage.value = e?.data?.statusMessage ?? 'Failed to load savings buckets.'
    buckets.value = []
  } finally {
    loading.value = false
  }
}

async function createBucket() {
  if (!createForm.value.name.trim()) {
    createError.value = 'Bucket name is required.'
    return
  }

  if (!Number.isFinite(createForm.value.targetAmount) || createForm.value.targetAmount <= 0) {
    createError.value = 'Target amount must be greater than 0.'
    return
  }

  creating.value = true
  createError.value = ''

  try {
    await $fetch<SavingsBucket>('/api/savings', {
      method: 'POST',
      body: {
        name: createForm.value.name,
        icon: createForm.value.icon,
        color: createForm.value.color,
        targetAmount: createForm.value.targetAmount,
        monthlyContribution: createForm.value.monthlyContribution,
        targetDate: createForm.value.targetDate || undefined,
      },
    })

    createOpen.value = false
    resetCreateForm()
    await loadBuckets()
    toast.add({ title: 'Savings bucket created' })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    createError.value = e?.data?.statusMessage ?? 'Failed to create bucket.'
  } finally {
    creating.value = false
  }
}

function openBucketDetail(bucketId: string) {
  selectedBucketId.value = bucketId
  detailOpen.value = true
}

function syncEditFormFromBucket(bucket: SavingsBucket | null) {
  if (!bucket) return

  editForm.value = {
    name: bucket.name,
    icon: bucket.icon ?? '',
    color: bucket.color ?? '#f59e0b',
    targetAmount: bucket.targetAmount,
    monthlyContribution: bucket.monthlyContribution,
    targetDate: bucket.targetDate ?? '',
    status: bucket.status,
  }
}

async function loadTransactions() {
  if (!selectedBucketId.value) {
    bucketTransactions.value = []
    return
  }

  transactionsLoading.value = true
  transactionsError.value = ''

  try {
    bucketTransactions.value = await $fetch<SavingsTransaction[]>(`/api/savings/${selectedBucketId.value}/transactions`)
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    transactionsError.value = e?.data?.statusMessage ?? 'Failed to load bucket transactions.'
    bucketTransactions.value = []
  } finally {
    transactionsLoading.value = false
  }
}

async function saveBucketChanges() {
  if (!selectedBucket.value) return

  if (!editForm.value.name.trim()) {
    saveBucketError.value = 'Bucket name is required.'
    return
  }

  if (!Number.isFinite(editForm.value.targetAmount) || editForm.value.targetAmount <= 0) {
    saveBucketError.value = 'Target amount must be greater than 0.'
    return
  }

  savingBucket.value = true
  saveBucketError.value = ''

  try {
    const updated = await $fetch<SavingsBucket>(`/api/savings/${selectedBucket.value.id}`, {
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

    buckets.value = buckets.value.map(bucket =>
      bucket.id === updated.id ? updated : bucket,
    )
    syncEditFormFromBucket(updated)
    toast.add({ title: 'Bucket updated' })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    saveBucketError.value = e?.data?.statusMessage ?? 'Failed to update bucket.'
  } finally {
    savingBucket.value = false
  }
}

async function toggleBucketStatus(bucket: SavingsBucket) {
  const status = bucket.status === 'paused' ? 'active' : 'paused'

  try {
    const updated = await $fetch<SavingsBucket>(`/api/savings/${bucket.id}`, {
      method: 'PUT',
      body: { status },
    })

    buckets.value = buckets.value.map(item => (item.id === updated.id ? updated : item))

    if (selectedBucketId.value === updated.id) {
      syncEditFormFromBucket(updated)
    }
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Failed to update status', color: 'error' })
  }
}

async function submitTransaction() {
  if (!selectedBucket.value) return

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
    const result = await $fetch<SavingsTransactionPostResponse>(`/api/savings/${selectedBucket.value.id}/transactions`, {
      method: 'POST',
      body: {
        amount: signedAmount,
        note: transactionForm.value.note,
        date: transactionForm.value.date,
      },
    })

    buckets.value = buckets.value.map((bucket) => {
      if (bucket.id !== selectedBucket.value?.id) return bucket
      return {
        ...bucket,
        currentAmount: result.bucket.currentAmount,
        targetAmount: result.bucket.targetAmount,
        progress: result.bucket.progress,
        status: result.bucket.status,
        completedAt: result.bucket.status === 'completed'
          ? (bucket.completedAt ?? new Date().toISOString())
          : null,
      }
    })

    transactionForm.value.amount = 0
    transactionForm.value.note = ''
    await loadTransactions()
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    transactionError.value = e?.data?.statusMessage ?? 'Failed to post transaction.'
  } finally {
    postingTransaction.value = false
  }
}

async function confirmDeleteSelectedBucket() {
  if (!selectedBucket.value) return

  const confirmed = window.confirm(`Delete "${selectedBucket.value.name}" and all of its transactions?`)
  if (!confirmed) return

  deletingBucket.value = true

  try {
    await $fetch(`/api/savings/${selectedBucket.value.id}`, {
      method: 'DELETE',
    })

    detailOpen.value = false
    selectedBucketId.value = null
    bucketTransactions.value = []
    await loadBuckets()
    toast.add({ title: 'Bucket deleted' })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Failed to delete bucket', color: 'error' })
  } finally {
    deletingBucket.value = false
  }
}

function onDragStart(bucketId: string) {
  draggedBucketId.value = bucketId
}

function onDragEnd() {
  draggedBucketId.value = null
}

async function reorderBefore(targetBucketId: string) {
  if (!draggedBucketId.value || draggedBucketId.value === targetBucketId || reorderSaving.value) return

  const ids = activeBuckets.value.map(bucket => bucket.id)
  const from = ids.indexOf(draggedBucketId.value)
  const to = ids.indexOf(targetBucketId)
  if (from < 0 || to < 0) return

  const reordered = [...ids]
  const [dragged] = reordered.splice(from, 1)
  reordered.splice(to, 0, dragged)

  await persistReorder(reordered)
}

async function reorderToEnd() {
  if (!draggedBucketId.value || reorderSaving.value) return

  const ids = activeBuckets.value.map(bucket => bucket.id)
  const from = ids.indexOf(draggedBucketId.value)
  if (from < 0 || from === ids.length - 1) return

  const reordered = [...ids]
  const [dragged] = reordered.splice(from, 1)
  reordered.push(dragged)

  await persistReorder(reordered)
}

async function persistReorder(reorderedIds: string[]) {
  const payload = reorderedIds.map((id, index) => ({ id, priority: index + 1 }))

  const nextBuckets = buckets.value.map((bucket) => {
    const reorderedItem = payload.find(item => item.id === bucket.id)
    if (!reorderedItem) return bucket
    return { ...bucket, priority: reorderedItem.priority }
  })

  buckets.value = nextBuckets
  reorderSaving.value = true

  try {
    await $fetch('/api/savings/reorder', {
      method: 'PUT',
      body: { order: payload },
    })
  } catch {
    // restore prior order from server if persist fails
    await loadBuckets()
    toast.add({ title: 'Could not save bucket order', color: 'error' })
  } finally {
    reorderSaving.value = false
    draggedBucketId.value = null
  }
}

watch(selectedBucket, (bucket) => {
  if (bucket) {
    syncEditFormFromBucket(bucket)
  }
}, { immediate: true })

watch(
  () => detailOpen.value,
  async (open) => {
    if (!open) {
      detailError.value = ''
      transactionsError.value = ''
      transactionError.value = ''
      return
    }

    if (!selectedBucketId.value) return

    detailLoading.value = true
    detailError.value = ''

    try {
      await loadTransactions()
    } catch (error: unknown) {
      const e = error as { data?: { statusMessage?: string } }
      detailError.value = e?.data?.statusMessage ?? 'Failed to load bucket details.'
    } finally {
      detailLoading.value = false
    }
  },
)

onMounted(async () => {
  await loadBuckets()
})
</script>

<template>
  <div class="bp-page-shell bp-page-shell--wide space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">Savings Buckets</h1>
        <p class="text-sm text-gray-600 dark:text-gray-300 mt-1">
          You've saved {{ formatMoney(totalSaved) }} across {{ buckets.length }} goal{{ buckets.length === 1 ? '' : 's' }}.
        </p>
      </div>
      <UButton icon="i-heroicons-plus" @click="createOpen = true">
        New Bucket
      </UButton>
    </div>

    <UAlert v-if="errorMessage" color="error" :description="errorMessage" />

    <div class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
      <p class="text-sm text-gray-600 dark:text-gray-300">
        Monthly contributions: <span class="font-semibold text-gray-900 dark:text-white">{{ formatMoney(totalMonthlyContributions) }}/mo</span>
      </p>
      <div class="h-3 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
        <div class="h-full bg-amber-500 transition-all duration-500" :style="{ width: `${overallProgress}%` }" />
      </div>
      <p class="text-xs text-gray-500 dark:text-gray-400">
        {{ Math.round(overallProgress) }}% of {{ formatMoney(totalTarget) }} total targets funded.
      </p>
    </div>

    <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      <div
        v-for="i in 6"
        :key="i"
        class="h-44 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-gray-800 animate-pulse"
      />
    </div>

    <div
      v-else-if="!hasBuckets"
      class="rounded-xl border border-dashed border-amber-300 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/20 p-8 text-center"
    >
      <UIcon name="i-heroicons-sparkles" class="w-10 h-10 mx-auto text-amber-500" />
      <h2 class="mt-3 text-lg font-semibold text-gray-900 dark:text-white">Start saving for something you love</h2>
      <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">
        Create your first savings goal to start tracking progress.
      </p>
      <UButton class="mt-4" icon="i-heroicons-plus" @click="createOpen = true">
        Create Bucket
      </UButton>
    </div>

    <template v-else>
      <section>
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Active Goals</h2>
          <p class="text-xs text-gray-500 dark:text-gray-400">Drag cards to reorder priority</p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div
            v-for="bucket in activeBuckets"
            :key="bucket.id"
            draggable="true"
            class="space-y-2"
            @dragstart="onDragStart(bucket.id)"
            @dragover.prevent
            @drop.prevent="reorderBefore(bucket.id)"
            @dragend="onDragEnd"
          >
            <SavingsBucketCard :bucket="bucket" @open="openBucketDetail(bucket.id)" />
            <div class="flex items-center justify-between gap-2 px-1">
              <UButton
                size="xs"
                variant="soft"
                color="neutral"
                :icon="bucket.status === 'paused' ? 'i-heroicons-play' : 'i-heroicons-pause'"
                @click="toggleBucketStatus(bucket)"
              >
                {{ bucket.status === 'paused' ? 'Resume' : 'Pause' }}
              </UButton>
              <span class="text-xs text-gray-500 dark:text-gray-400">Priority {{ bucket.priority }}</span>
            </div>
          </div>

          <button
            type="button"
            class="rounded-xl border-2 border-dashed border-amber-300 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 p-6 text-left hover:border-amber-400 transition-colors"
            @click="createOpen = true"
            @dragover.prevent
            @drop.prevent="reorderToEnd"
          >
            <UIcon name="i-heroicons-plus-circle" class="w-8 h-8 text-amber-600 dark:text-amber-400" />
            <p class="mt-3 font-semibold text-gray-900 dark:text-white">New Bucket</p>
            <p class="text-sm text-gray-600 dark:text-gray-300 mt-1">Add another goal and keep momentum.</p>
          </button>
        </div>
      </section>

      <details
        v-if="completedBuckets.length > 0"
        class="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4"
      >
        <summary class="cursor-pointer text-lg font-semibold text-gray-900 dark:text-white">
          Goals you've crushed ({{ completedBuckets.length }})
        </summary>
        <div class="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div v-for="bucket in completedBuckets" :key="bucket.id" class="space-y-2">
            <SavingsBucketCard :bucket="bucket" @open="openBucketDetail(bucket.id)" />
            <p class="text-xs text-gray-500 dark:text-gray-400 px-1">Completed {{ formatDate(bucket.completedAt) }}</p>
          </div>
        </div>
      </details>
    </template>

    <UModal v-model:open="createOpen" title="Create Savings Bucket" class="bp-modal-form">
      <template #body>
        <div class="space-y-4">
          <UFormField label="Name" required>
            <UInput v-model="createForm.name" placeholder="e.g. PS6" />
          </UFormField>

          <div class="grid grid-cols-2 gap-3">
            <UFormField label="Icon">
              <UInput v-model="createForm.icon" placeholder="🎮" />
            </UFormField>
            <UFormField label="Color">
              <UInput v-model="createForm.color" type="color" />
            </UFormField>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <UFormField label="Target Amount ($)" required>
              <UInput v-model.number="createForm.targetAmount" type="number" step="0.01" min="0.01" />
            </UFormField>
            <UFormField label="Monthly Contribution ($)">
              <UInput v-model.number="createForm.monthlyContribution" type="number" step="0.01" min="0" />
            </UFormField>
          </div>

          <UFormField label="Target Date">
            <UInput v-model="createForm.targetDate" type="date" />
          </UFormField>

          <p v-if="createError" class="text-sm text-red-500">{{ createError }}</p>

          <div class="flex justify-end gap-2">
            <UButton variant="outline" color="neutral" @click="createOpen = false">
              Cancel
            </UButton>
            <UButton :loading="creating" @click="createBucket">
              Create Bucket
            </UButton>
          </div>
        </div>
      </template>
    </UModal>

    <USlideover :open="detailOpen" side="right" @update:open="detailOpen = $event">
      <template #header>
        <div class="flex items-center gap-2">
          <span class="text-lg">{{ selectedBucket?.icon || '🎯' }}</span>
          <h3 class="text-lg font-semibold text-gray-900 dark:text-white">
            {{ selectedBucket?.name || 'Bucket Details' }}
          </h3>
        </div>
      </template>

      <div class="p-4 space-y-4">
        <UAlert v-if="detailError" color="error" :description="detailError" />

        <div v-if="detailLoading && selectedBucket" class="space-y-2">
          <div class="h-20 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
          <div class="h-32 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
        </div>

        <template v-else-if="selectedBucket">
          <div class="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <p class="text-sm text-gray-500">Progress</p>
              <p class="text-sm font-semibold text-gray-900 dark:text-white">{{ Math.round(selectedBucket.progress) }}%</p>
            </div>
            <div class="h-2 rounded bg-gray-100 dark:bg-gray-800 overflow-hidden">
              <div
                class="h-full transition-all"
                :style="{
                  width: `${selectedBucket.progress}%`,
                  backgroundColor: selectedBucket.color || '#f59e0b',
                }"
              />
            </div>
            <p class="text-sm text-gray-700 dark:text-gray-300">
              {{ formatMoney(selectedBucket.currentAmount) }} of {{ formatMoney(selectedBucket.targetAmount) }} saved
            </p>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              ETA: {{ selectedBucket.eta ? formatDate(selectedBucket.eta) : 'No projection yet' }}
              <template v-if="selectedBucket.targetDate"> • Target: {{ formatDate(selectedBucket.targetDate) }}</template>
            </p>
          </div>

          <div class="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
            <h4 class="font-semibold text-gray-900 dark:text-white">Edit Bucket</h4>

            <UFormField label="Name" required>
              <UInput v-model="editForm.name" />
            </UFormField>

            <div class="grid grid-cols-2 gap-3">
              <UFormField label="Icon">
                <UInput v-model="editForm.icon" />
              </UFormField>
              <UFormField label="Color">
                <UInput v-model="editForm.color" type="color" />
              </UFormField>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <UFormField label="Target ($)">
                <UInput v-model.number="editForm.targetAmount" type="number" step="0.01" min="0.01" />
              </UFormField>
              <UFormField label="Monthly ($)">
                <UInput v-model.number="editForm.monthlyContribution" type="number" step="0.01" min="0" />
              </UFormField>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <UFormField label="Target Date">
                <UInput v-model="editForm.targetDate" type="date" />
              </UFormField>
              <UFormField label="Status">
                <USelect v-model="editForm.status" :items="statusOptions" />
              </UFormField>
            </div>

            <p v-if="saveBucketError" class="text-sm text-red-500">{{ saveBucketError }}</p>

            <UButton :loading="savingBucket" @click="saveBucketChanges">
              Save Changes
            </UButton>
          </div>

          <div class="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
            <h4 class="font-semibold text-gray-900 dark:text-white">Deposit or Withdraw</h4>

            <div class="grid grid-cols-2 gap-3">
              <UFormField label="Type">
                <USelect
                  v-model="transactionForm.type"
                  :items="[
                    { label: 'Deposit', value: 'deposit' },
                    { label: 'Withdrawal', value: 'withdrawal' },
                  ]"
                />
              </UFormField>
              <UFormField label="Amount ($)">
                <UInput v-model.number="transactionForm.amount" type="number" step="0.01" min="0.01" />
              </UFormField>
            </div>

            <UFormField label="Date">
              <UInput v-model="transactionForm.date" type="date" />
            </UFormField>

            <UFormField label="Note">
              <UInput v-model="transactionForm.note" placeholder="Optional note" />
            </UFormField>

            <p v-if="transactionError" class="text-sm text-red-500">{{ transactionError }}</p>

            <UButton :loading="postingTransaction" @click="submitTransaction">
              Add Transaction
            </UButton>
          </div>

          <div class="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
            <h4 class="font-semibold text-gray-900 dark:text-white">Milestones</h4>

            <div class="grid grid-cols-2 gap-2">
              <div
                v-for="milestone in milestones"
                :key="milestone.threshold"
                class="rounded-md border px-3 py-2 text-sm"
                :class="milestone.achieved
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/20'
                  : 'border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/60'"
              >
                <p class="font-medium text-gray-900 dark:text-white">
                  {{ milestone.threshold }}%
                  <span v-if="milestone.achieved">✓</span>
                </p>
                <p v-if="!milestone.achieved" class="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {{ formatMoney(milestone.remaining) }} to go
                </p>
              </div>
            </div>

            <p
              class="text-sm"
              :class="nextMilestone ? 'text-gray-600 dark:text-gray-300' : 'text-emerald-600 dark:text-emerald-400 font-medium'"
            >
              {{ nextMilestoneMessage }}
            </p>

            <p v-if="!nextMilestone" class="text-sm text-gray-600 dark:text-gray-300">
              You saved {{ formatMoney(selectedBucket.targetAmount) }} for your {{ selectedBucket.name }}! What's next?
            </p>
          </div>

          <div class="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
            <h4 class="font-semibold text-gray-900 dark:text-white">Transactions</h4>

            <p v-if="transactionsError" class="text-sm text-red-500">{{ transactionsError }}</p>
            <div v-else-if="transactionsLoading" class="space-y-2">
              <div v-for="i in 4" :key="i" class="h-10 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
            </div>
            <div v-else-if="bucketTransactions.length === 0" class="text-sm text-gray-500 dark:text-gray-400">
              No transactions yet.
            </div>
            <div
              v-else
              class="divide-y divide-gray-100 dark:divide-gray-800"
            >
              <div
                v-for="tx in bucketTransactions"
                :key="tx.id"
                class="py-2 flex items-center justify-between gap-2"
              >
                <div class="min-w-0">
                  <p class="text-sm text-gray-900 dark:text-white truncate">{{ tx.note || 'Savings movement' }}</p>
                  <p class="text-xs text-gray-500 dark:text-gray-400">{{ formatDate(tx.date) }}</p>
                </div>
                <span
                  class="text-sm font-semibold"
                  :class="tx.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'"
                >
                  {{ tx.amount >= 0 ? '+' : '' }}{{ formatMoney(tx.amount) }}
                </span>
              </div>
            </div>
          </div>

          <UButton
            color="error"
            variant="outline"
            icon="i-heroicons-trash"
            :loading="deletingBucket"
            @click="confirmDeleteSelectedBucket"
          >
            Delete Bucket
          </UButton>
        </template>
      </div>
    </USlideover>
  </div>
</template>
