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

const reorderSaving = ref(false)
const draggedBucketId = ref<string | null>(null)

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

async function toggleBucketStatus(bucket: SavingsBucket) {
  const status = bucket.status === 'paused' ? 'active' : 'paused'

  try {
    const updated = await $fetch<SavingsBucket>(`/api/savings/${bucket.id}`, {
      method: 'PUT',
      body: { status },
    })

    buckets.value = buckets.value.map(item => (item.id === updated.id ? updated : item))
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Failed to update status', color: 'error' })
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
  if (!dragged) return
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
  if (!dragged) return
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

onMounted(async () => {
  await loadBuckets()
})
</script>

<template>
  <div class="bp-page-shell bp-page-shell--wide space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-xl font-semibold text-gray-100">Savings Buckets</h1>
        <p class="mt-1 text-sm text-gray-400">
          You've saved {{ formatMoney(totalSaved) }} across {{ buckets.length }} goal{{ buckets.length === 1 ? '' : 's' }}.
        </p>
      </div>
      <UButton size="sm" icon="i-heroicons-plus" @click="createOpen = true">
        New Bucket
      </UButton>
    </div>

    <UAlert v-if="errorMessage" color="error" :description="errorMessage" />

    <div class="bp-surface-panel bp-accent-rail p-3 space-y-2">
      <p class="text-sm text-gray-300">
        Monthly contributions: <span class="font-semibold text-gray-100">{{ formatMoney(totalMonthlyContributions) }}/mo</span>
      </p>
      <div class="h-2.5 overflow-hidden rounded-full bg-gray-800">
        <div class="h-full bg-amber-500 transition-all duration-500" :style="{ width: `${overallProgress}%` }" />
      </div>
      <p class="text-xs text-gray-500">
        {{ Math.round(overallProgress) }}% of {{ formatMoney(totalTarget) }} total targets funded.
      </p>
    </div>

    <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
      <div
        v-for="i in 6"
        :key="i"
        class="h-36 rounded-lg border border-gray-800 bg-gray-800/70 animate-pulse"
      />
    </div>

    <div
      v-else-if="!hasBuckets"
      class="bp-surface-panel bp-accent-rail rounded-xl border border-dashed border-amber-700/60 p-4 text-center"
    >
      <UIcon name="i-heroicons-sparkles" class="mx-auto h-9 w-9 text-amber-400" />
      <h2 class="mt-2 text-base font-semibold text-gray-100">Start saving for something you love</h2>
      <p class="mt-1 text-sm text-gray-400">
        Create your first savings goal to start tracking progress.
      </p>
      <UButton class="mt-3" size="sm" icon="i-heroicons-plus" @click="createOpen = true">
        Create Bucket
      </UButton>
    </div>

    <template v-else>
      <section>
        <div class="mb-2.5 flex items-center justify-between">
          <h2 class="text-base font-semibold text-gray-100">Active Goals</h2>
          <p class="text-xs text-gray-500">Drag cards to reorder priority</p>
        </div>

        <div class="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          <div
            v-for="bucket in activeBuckets"
            :key="bucket.id"
            class="space-y-1.5"
            @dragover.prevent
            @drop.prevent="reorderBefore(bucket.id)"
          >
            <NuxtLink :to="`/savings/${bucket.id}`" class="block">
              <SavingsBucketCard :bucket="bucket" />
            </NuxtLink>
            <div class="flex items-center justify-between gap-2 px-1">
              <div class="flex items-center gap-1.5">
                <UButton
                  size="xs"
                  variant="outline"
                  color="neutral"
                  icon="i-heroicons-pencil-square"
                  :to="`/savings/${bucket.id}`"
                >
                  Edit
                </UButton>
                <UButton
                  size="xs"
                  variant="soft"
                  color="neutral"
                  :icon="bucket.status === 'paused' ? 'i-heroicons-play' : 'i-heroicons-pause'"
                  @click="toggleBucketStatus(bucket)"
                >
                  {{ bucket.status === 'paused' ? 'Resume' : 'Pause' }}
                </UButton>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-xs text-gray-500 dark:text-gray-400">Priority {{ bucket.priority }}</span>
                <button
                  type="button"
                  class="rounded p-1 text-gray-500 hover:text-gray-300"
                  draggable="true"
                  title="Drag to reorder"
                  @dragstart="onDragStart(bucket.id)"
                  @dragend="onDragEnd"
                >
                  <UIcon name="i-heroicons-bars-3" class="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            class="rounded-lg border border-dashed border-amber-700/60 bg-amber-950/10 p-3 text-left transition-colors hover:border-amber-500/70"
            @click="createOpen = true"
            @dragover.prevent
            @drop.prevent="reorderToEnd"
          >
            <UIcon name="i-heroicons-plus-circle" class="h-7 w-7 text-amber-400" />
            <p class="mt-2 font-semibold text-gray-100">New Bucket</p>
            <p class="mt-1 text-sm text-gray-400">Add another goal and keep momentum.</p>
          </button>
        </div>
      </section>

      <details
        v-if="completedBuckets.length > 0"
        class="bp-surface-panel bp-accent-rail rounded-xl p-3"
      >
        <summary class="cursor-pointer text-base font-semibold text-gray-100">
          Goals you've crushed ({{ completedBuckets.length }})
        </summary>
        <div class="mt-2.5 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          <div v-for="bucket in completedBuckets" :key="bucket.id" class="space-y-1.5">
            <NuxtLink :to="`/savings/${bucket.id}`" class="block">
              <SavingsBucketCard :bucket="bucket" />
            </NuxtLink>
            <div class="flex items-center justify-between gap-2 px-1">
              <p class="text-xs text-gray-500">Completed {{ formatDate(bucket.completedAt) }}</p>
              <UButton
                size="xs"
                variant="outline"
                color="neutral"
                icon="i-heroicons-pencil-square"
                :to="`/savings/${bucket.id}`"
              >
                Edit
              </UButton>
            </div>
          </div>
        </div>
      </details>
    </template>

    <UModal v-model:open="createOpen" title="Create Savings Bucket" class="bp-modal-form">
      <template #body>
        <div class="space-y-3">
          <UFormField label="Name" required>
            <UInput v-model="createForm.name" size="sm" placeholder="e.g. PS6" />
          </UFormField>

          <div class="grid grid-cols-2 gap-2.5">
            <UFormField label="Icon">
              <UInput v-model="createForm.icon" size="sm" placeholder="🎮" />
            </UFormField>
            <UFormField label="Color">
              <UInput v-model="createForm.color" size="sm" type="color" />
            </UFormField>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <UFormField label="Target Amount ($)" required>
              <UInput v-model.number="createForm.targetAmount" size="sm" type="number" step="0.01" min="0.01" />
            </UFormField>
            <UFormField label="Monthly Contribution ($)">
              <UInput v-model.number="createForm.monthlyContribution" size="sm" type="number" step="0.01" min="0" />
            </UFormField>
          </div>

          <UFormField label="Target Date">
            <UInput v-model="createForm.targetDate" size="sm" type="date" />
          </UFormField>

          <p v-if="createError" class="text-sm text-red-500">{{ createError }}</p>

          <div class="flex justify-end gap-2">
            <UButton size="sm" variant="outline" color="neutral" @click="createOpen = false">
              Cancel
            </UButton>
            <UButton size="sm" :loading="creating" @click="createBucket">
              Create Bucket
            </UButton>
          </div>
        </div>
      </template>
    </UModal>

  </div>
</template>
