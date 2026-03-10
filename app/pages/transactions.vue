<template>
  <div class="max-w-6xl mx-auto p-6 space-y-6">
    <div class="flex items-center justify-between">
      <h1 class="text-2xl font-bold">Transactions</h1>
      <UButton icon="i-heroicons-plus" @click="openAddModal">Add Transaction</UButton>
    </div>

    <!-- Filters -->
    <UCard>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <UFormField label="Scope">
          <USelect
            v-model="filters.scope"
            :items="scopeOptions"
            placeholder="All"
          />
        </UFormField>

        <UFormField label="Account">
          <USelect
            v-model="filters.accountId"
            :items="accountFilterOptions"
            placeholder="All accounts"
          />
        </UFormField>

        <UFormField label="Category">
          <USelect
            v-model="filters.categoryId"
            :items="categoryFilterOptions"
            placeholder="All categories"
          />
        </UFormField>

        <UFormField label="Start Date">
          <UInput v-model="filters.startDate" type="date" />
        </UFormField>

        <UFormField label="End Date">
          <UInput v-model="filters.endDate" type="date" />
        </UFormField>

        <UFormField label="Search" class="sm:col-span-2 lg:col-span-5">
          <UInput v-model="filters.search" placeholder="Search description..." icon="i-heroicons-magnifying-glass" />
        </UFormField>
      </div>

      <div class="flex justify-end mt-3 gap-2">
        <UButton variant="outline" @click="clearFilters">Clear</UButton>
        <UButton @click="loadTransactions(1)">Apply</UButton>
      </div>
    </UCard>

    <div
      v-if="categoryBudgetContext"
      class="rounded-lg border border-primary-200 dark:border-primary-900 bg-primary-50/50 dark:bg-primary-950/20 px-4 py-3"
    >
      <p class="text-sm text-primary-900 dark:text-primary-200">
        {{ categoryBudgetContext.name }}:
        {{ formatDollars(categoryBudgetContext.spent) }} of {{ formatDollars(categoryBudgetContext.budgetAmount) }}
        used this month ({{ Math.round(categoryBudgetContext.percentUsed) }}%).
      </p>
    </div>

    <!-- Transaction Table -->
    <UCard>
      <UTable :data="transactions" :columns="columns" :loading="loading">
        <template #date-cell="{ row }">
          <span class="text-sm">{{ formatDate(row.original.date) }}</span>
        </template>
        <template #description-cell="{ row }">
          <div class="flex items-center gap-2">
            <span>{{ row.original.description }}</span>
            <UIcon v-if="row.original.simplefinId" name="i-heroicons-cloud" class="text-blue-400 w-3 h-3" title="Synced from bank" />
            <UBadge v-if="row.original.isPending" color="warning" size="xs" variant="soft">Pending</UBadge>
          </div>
        </template>
        <template #amount-cell="{ row }">
          <span :class="row.original.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-red-600 dark:text-red-400 font-medium'">
            {{ formatDollars(row.original.amount) }}
          </span>
        </template>
        <template #categoryName-cell="{ row }">
          <span
            v-if="row.original.categoryName"
            class="text-sm"
          >{{ row.original.categoryName }}</span>
          <UButton
            v-else
            size="xs"
            variant="soft"
            color="neutral"
            @click="openCategoryModal(row.original)"
          >
            Uncategorized
          </UButton>
        </template>
        <template #accountName-cell="{ row }">
          <div class="text-sm">
            <p>{{ row.original.accountName }}</p>
            <p v-if="row.original.accountOwnerName && !row.original.isOwnAccount" class="text-xs text-gray-500">
              Owner: {{ row.original.accountOwnerName }}
            </p>
          </div>
        </template>
        <template #splitType-cell="{ row }">
          <div v-if="row.original.isSharedAccount && row.original.amount < 0" class="flex items-center gap-2">
            <HouseholdSplit
              :transaction-id="row.original.id"
              :current-split-type="row.original.splitType"
              :amount="row.original.amount"
              @update:split-type="updateTransactionSplit(row.original, $event)"
            />
          </div>
          <span v-else class="text-xs text-gray-400">—</span>
        </template>
        <template #assignedToName-cell="{ row }">
          <span class="text-sm">{{ row.original.assignedToName ?? '—' }}</span>
        </template>
        <template #actions-cell="{ row }">
          <div class="flex gap-2">
            <UButton size="xs" variant="outline" icon="i-heroicons-pencil" @click="openEditModal(row.original)">
              Edit
            </UButton>
            <UButton size="xs" color="error" variant="outline" icon="i-heroicons-trash" @click="confirmDelete(row.original)">
              Delete
            </UButton>
          </div>
        </template>
      </UTable>

      <!-- Pagination -->
      <div v-if="totalPages > 1" class="flex justify-center mt-4">
        <UPagination v-model:page="currentPage" :total="total" :items-per-page="limit" />
      </div>
    </UCard>

    <!-- Add / Edit Transaction Modal -->
    <UModal v-model:open="showModal" :title="editingTransaction ? 'Edit Transaction' : 'Add Transaction'" class="bp-modal-form">
      <template #body>
        <TransactionForm
          :accounts="accounts"
          :categories="categories"
          :initial="editingTransaction ? transactionToForm(editingTransaction) : undefined"
          :submit-label="editingTransaction ? 'Save Changes' : 'Add Transaction'"
          @submit="handleTransactionSubmit"
          @cancel="showModal = false"
        />
        <p v-if="submitError" class="text-red-500 text-sm mt-2">{{ submitError }}</p>
      </template>
    </UModal>

    <!-- Assign Category Modal -->
    <UModal v-model:open="showCategoryModal" title="Assign Category" class="bp-modal-compact">
      <template #body>
        <UFormField label="Category">
          <USelect
            v-model="categoryAssignId"
            :items="categorySelectOptions"
            placeholder="Select category"
          />
        </UFormField>
        <p v-if="categoryError" class="text-red-500 text-sm mt-2">{{ categoryError }}</p>
        <div class="flex justify-end gap-2 mt-4">
          <UButton variant="outline" @click="showCategoryModal = false">Cancel</UButton>
          <UButton :loading="assigningCategory" @click="assignCategory">Save</UButton>
        </div>
      </template>
    </UModal>

    <!-- Delete Confirmation Modal -->
    <UModal v-model:open="showDeleteModal" title="Delete Transaction">
      <template #body>
        <p class="text-gray-700 dark:text-gray-300">
          Are you sure you want to delete this transaction (<strong>{{ deletingTransaction?.description }}</strong>)?
          This will reverse the balance change.
        </p>
        <p v-if="deleteError" class="mt-2 text-red-500 text-sm">{{ deleteError }}</p>
        <div class="flex justify-end gap-2 mt-4">
          <UButton variant="outline" @click="showDeleteModal = false">Cancel</UButton>
          <UButton color="error" :loading="deleting" @click="deleteTransaction">Delete</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import { buildGroupedLeafCategoryItems } from '../utils/categories'

definePageMeta({ middleware: 'auth' })

const toast = useToast()
const route = useRoute()
const SELECT_CATEGORY_VALUE = '__select_category__'

interface Transaction {
  id: string
  accountId: string
  accountName: string | null
  accountOwnerName: string | null
  accountVisibility: 'shared' | 'private' | 'balance_only' | null
  isOwnAccount: boolean
  isSharedAccount: boolean
  categoryId: string | null
  categoryName: string | null
  amount: number
  description: string
  date: string
  isRecurring: boolean
  isPending: boolean
  simplefinId: string | null
  splitType: 'equal' | 'custom' | 'mine' | 'theirs' | null
  assignedTo: string | null
  assignedToName: string | null
}

interface Account {
  id: string
  name: string
  visibility?: 'shared' | 'private' | 'balance_only'
  isOwn?: boolean
}

interface Category {
  id: string
  name: string
  parentId?: string | null
  isAssignable?: boolean
}

interface CategoryBudgetContext {
  id: string
  name: string
  budgetAmount: number
  spent: number
  percentUsed: number
}

const transactions = ref<Transaction[]>([])
const accounts = ref<Account[]>([])
const categories = ref<Category[]>([])
const loading = ref(false)
const total = ref(0)
const currentPage = ref(1)
const limit = 50
const totalPages = computed(() => Math.ceil(total.value / limit))

const filters = ref({
  scope: 'all',
  accountId: '',
  categoryId: '',
  startDate: '',
  endDate: '',
  search: '',
})

const columns = [
  { accessorKey: 'date', header: 'Date' },
  { accessorKey: 'description', header: 'Description' },
  { accessorKey: 'categoryName', header: 'Category' },
  { accessorKey: 'accountName', header: 'Account' },
  { accessorKey: 'splitType', header: 'Split' },
  { accessorKey: 'assignedToName', header: 'Assigned' },
  { accessorKey: 'amount', header: 'Amount' },
  { id: 'actions', header: '' },
]

const scopeOptions = [
  { label: 'All', value: 'all' },
  { label: 'Shared', value: 'shared' },
  { label: 'Personal', value: 'personal' },
]

const accountFilterOptions = computed(() => [
  { label: 'All accounts', value: '' },
  ...accounts.value.map((a) => ({ label: a.name, value: a.id })),
])

const categoryFilterOptions = computed(() => [
  [
    { label: 'All categories', value: '' },
    { label: 'Uncategorized', value: 'uncategorized' },
  ],
  ...buildGroupedLeafCategoryItems(categories.value),
])

const categorySelectOptions = computed(() =>
  buildGroupedLeafCategoryItems(categories.value, {
    emptyOption: { label: 'Select category', value: SELECT_CATEGORY_VALUE },
  }),
)

const categoryBudgetContext = ref<CategoryBudgetContext | null>(null)

// Add/Edit modal
const showModal = ref(false)
const editingTransaction = ref<Transaction | null>(null)
const submitError = ref('')

// Category assignment modal
const showCategoryModal = ref(false)
const categoryTargetTransaction = ref<Transaction | null>(null)
const categoryAssignId = ref(SELECT_CATEGORY_VALUE)
const assigningCategory = ref(false)
const categoryError = ref('')

// Delete modal
const showDeleteModal = ref(false)
const deletingTransaction = ref<Transaction | null>(null)
const deleting = ref(false)
const deleteError = ref('')

function formatDollars(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value)
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00')
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function transactionToForm(tx: Transaction) {
  return {
    description: tx.description,
    amount: tx.amount,
    date: tx.date,
    accountId: tx.accountId,
    categoryId: tx.categoryId,
  }
}

function clearFilters() {
  filters.value = { scope: 'all', accountId: '', categoryId: '', startDate: '', endDate: '', search: '' }
  categoryBudgetContext.value = null
  loadTransactions(1)
}

async function loadCategoryBudgetContext() {
  if (!filters.value.categoryId || filters.value.categoryId === 'uncategorized') {
    categoryBudgetContext.value = null
    return
  }

  try {
    const month = new Date().toISOString().slice(0, 7)
    const summary = await $fetch<{
      categories: CategoryBudgetContext[]
    }>('/api/budgets/summary', {
      params: { month },
    })

    categoryBudgetContext.value = summary.categories.find(
      category => category.id === filters.value.categoryId,
    ) ?? null
  } catch {
    categoryBudgetContext.value = null
  }
}

async function loadTransactions(page = currentPage.value) {
  loading.value = true
  try {
    const params: Record<string, string | number> = { page, limit }
    if (filters.value.scope) params.scope = filters.value.scope
    if (filters.value.accountId) params.accountId = filters.value.accountId
    if (filters.value.categoryId) params.categoryId = filters.value.categoryId
    if (filters.value.startDate) params.startDate = filters.value.startDate
    if (filters.value.endDate) params.endDate = filters.value.endDate
    if (filters.value.search) params.search = filters.value.search

    const res = await $fetch<{ transactions: Transaction[]; total: number; page: number; totalPages: number }>(
      '/api/transactions',
      { params },
    )
    transactions.value = res.transactions
    total.value = res.total
    currentPage.value = res.page
  } catch {
    transactions.value = []
  } finally {
    loading.value = false
  }
}

async function updateTransactionSplit(
  transaction: Transaction,
  splitType: 'equal' | 'custom' | 'mine' | 'theirs',
) {
  try {
    await $fetch(`/api/transactions/${transaction.id}/split`, {
      method: 'PUT',
      body: { splitType },
    })
    await loadTransactions(currentPage.value)
  } catch (error: any) {
    toast.add({
      title: error?.data?.statusMessage ?? 'Failed to update split',
      color: 'error',
    })
  }
}

async function loadAccounts() {
  try {
    const rows = await $fetch<Account[]>('/api/accounts')
    accounts.value = rows.filter(account => account.isOwn || account.visibility !== 'balance_only')
  } catch {
    accounts.value = []
  }
}

async function loadCategories() {
  try {
    categories.value = await $fetch<Category[]>('/api/categories')
  } catch {
    categories.value = []
  }
}

function openAddModal() {
  editingTransaction.value = null
  submitError.value = ''
  showModal.value = true
}

function openEditModal(tx: Transaction) {
  editingTransaction.value = tx
  submitError.value = ''
  showModal.value = true
}

async function handleTransactionSubmit(data: {
  description: string
  amount: number
  date: string
  accountId: string
  categoryId: string | null
}) {
  submitError.value = ''
  try {
    if (editingTransaction.value) {
      await $fetch(`/api/transactions/${editingTransaction.value.id}`, {
        method: 'PUT',
        body: data,
      })
    } else {
      await $fetch('/api/transactions', {
        method: 'POST',
        body: data,
      })
    }
    showModal.value = false
    await loadTransactions()
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    submitError.value = e?.data?.statusMessage ?? 'An error occurred.'
  }
}

function openCategoryModal(tx: Transaction) {
  categoryTargetTransaction.value = tx
  categoryAssignId.value = tx.categoryId ?? SELECT_CATEGORY_VALUE
  categoryError.value = ''
  showCategoryModal.value = true
}

async function assignCategory() {
  if (!categoryTargetTransaction.value || categoryAssignId.value === SELECT_CATEGORY_VALUE) return
  assigningCategory.value = true
  categoryError.value = ''
  try {
    await $fetch(`/api/transactions/${categoryTargetTransaction.value.id}`, {
      method: 'PUT',
      body: { categoryId: categoryAssignId.value },
    })

    // Auto-learn: if this is a synced transaction, suggest a categorization rule
    const tx = categoryTargetTransaction.value
    if (tx.simplefinId) {
      try {
        const suggestion = await $fetch<{
          exists: boolean
          suggestion?: { pattern: string; categoryId: string; categoryName: string }
        }>('/api/categories/rules/suggest', {
          method: 'POST',
          body: { transactionId: tx.id, categoryId: categoryAssignId.value },
        })

        if (!suggestion.exists && suggestion.suggestion) {
          const { pattern, categoryId: suggestedCategoryId, categoryName } = suggestion.suggestion
          toast.add({
            title: `Always categorize "${pattern}" as ${categoryName}?`,
            actions: [
              {
                label: 'Yes',
                onClick: async () => {
                  try {
                    const result = await $fetch<{ appliedCount?: number }>('/api/categories/rules', {
                      method: 'POST',
                      body: {
                        pattern,
                        categoryId: suggestedCategoryId,
                        applyRetroactive: true,
                      },
                    })
                    const appliedCount = result.appliedCount ?? 0
                    toast.add({
                      title: appliedCount > 0
                        ? `Rule saved. Applied to ${appliedCount} uncategorized transaction(s).`
                        : 'Rule saved',
                      color: 'success',
                    })
                    await loadTransactions(currentPage.value)
                  } catch {
                    toast.add({ title: 'Failed to save rule', color: 'error' })
                  }
                },
              },
              {
                label: 'No',
              },
            ],
          })
        }
      } catch {
        // Suggestion endpoint failure is non-critical; silently ignore
      }
    }

    showCategoryModal.value = false
    await loadTransactions()
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    categoryError.value = e?.data?.statusMessage ?? 'An error occurred.'
  } finally {
    assigningCategory.value = false
  }
}

function confirmDelete(tx: Transaction) {
  deletingTransaction.value = tx
  deleteError.value = ''
  showDeleteModal.value = true
}

async function deleteTransaction() {
  if (!deletingTransaction.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await $fetch(`/api/transactions/${deletingTransaction.value.id}`, { method: 'DELETE' })
    showDeleteModal.value = false
    await loadTransactions()
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    deleteError.value = e?.data?.statusMessage ?? 'An error occurred.'
  } finally {
    deleting.value = false
  }
}

watch(currentPage, (page) => loadTransactions(page))

watch(
  () => filters.value.categoryId,
  () => {
    loadCategoryBudgetContext()
  },
)

onMounted(() => {
  if (typeof route.query.scope === 'string' && ['all', 'shared', 'personal'].includes(route.query.scope)) {
    filters.value.scope = route.query.scope
  }
  if (typeof route.query.accountId === 'string') {
    filters.value.accountId = route.query.accountId
  }
  if (typeof route.query.categoryId === 'string') {
    filters.value.categoryId = route.query.categoryId
  }
  if (typeof route.query.startDate === 'string') {
    filters.value.startDate = route.query.startDate
  }
  if (typeof route.query.endDate === 'string') {
    filters.value.endDate = route.query.endDate
  }
  if (typeof route.query.search === 'string') {
    filters.value.search = route.query.search
  }

  loadAccounts()
  loadCategories()
  loadTransactions(1)
  loadCategoryBudgetContext()
})
</script>
