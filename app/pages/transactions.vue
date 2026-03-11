<template>
  <div class="tx-page">
    <div class="tx-ledger-shell">
      <section class="tx-main">
        <header class="tx-headline">
          <div>
            <p class="tx-kicker">Ledger</p>
            <h1 class="tx-month-title">{{ activeMonthLabel }}</h1>
            <p class="tx-subtitle">
              Review activity quickly, stay aware of your flow, and keep categorization lightweight.
            </p>
          </div>
          <div class="tx-headline-actions">
            <p class="tx-range-pill">Showing {{ shownRangeLabel }}</p>
            <UButton size="sm" color="neutral" variant="outline" icon="i-heroicons-arrow-path" @click="loadTransactions(1)">
              Refresh
            </UButton>
            <UButton size="sm" icon="i-heroicons-plus" @click="openAddModal">
              Add transaction
            </UButton>
          </div>
        </header>

        <UCard class="bp-surface-panel bp-accent-rail tx-toolbar-panel">
          <div class="tx-toolbar-main">
            <UInput
              v-model="filters.search"
              size="sm"
              class="tx-search-input"
              placeholder="Search merchant, note, or amount..."
              icon="i-heroicons-magnifying-glass"
              @keyup.enter="loadTransactions(1)"
            />
            <div class="tx-toolbar-actions">
              <UButton
                size="sm"
                color="neutral"
                variant="ghost"
                :icon="showAdvancedFilters ? 'i-heroicons-funnel-solid' : 'i-heroicons-funnel'"
                @click="showAdvancedFilters = !showAdvancedFilters"
              >
                {{ advancedFilterLabel }}
              </UButton>
              <UButton size="sm" variant="outline" @click="clearFilters">Clear filters</UButton>
              <UButton size="sm" @click="loadTransactions(1)">Apply filters</UButton>
            </div>
          </div>

          <div class="tx-toolbar-secondary">
            <div v-if="hasSharedContext" class="tx-scope-group">
              <p class="tx-mini-label">Scope</p>
              <div class="tx-scope-pills">
                <UButton
                  v-for="scope in scopeOptions"
                  :key="scope.value"
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  class="tx-scope-pill"
                  :data-active="filters.scope === scope.value"
                  @click="filters.scope = scope.value"
                >
                  {{ scope.label }}
                </UButton>
              </div>
            </div>

            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              :icon="showPending ? 'i-heroicons-eye' : 'i-heroicons-eye-slash'"
              class="tx-pending-toggle"
              @click="showPending = !showPending"
            >
              {{ showPending ? `Hide pending (${pendingCount})` : `Show pending (${pendingCount})` }}
            </UButton>

            <p class="tx-range-label">Showing {{ displayedTransactions.length }}</p>
          </div>

          <div class="tx-advanced" :data-open="showAdvancedFilters">
            <div class="tx-advanced-inner grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2 xl:grid-cols-4">
              <UFormField label="Account">
                <USelect
                  v-model="filters.accountId"
                  size="sm"
                  :items="accountFilterOptions"
                  placeholder="All accounts"
                />
              </UFormField>

              <UFormField label="Category">
                <USelect
                  v-model="filters.categoryId"
                  size="sm"
                  :items="categoryFilterOptions"
                  placeholder="All categories"
                />
              </UFormField>

              <UFormField label="Start Date">
                <UPopover>
                  <UButton
                    type="button"
                    color="neutral"
                    variant="outline"
                    icon="i-heroicons-calendar-days"
                    size="sm"
                    class="w-full justify-start"
                  >
                    {{ formatFilterDateLabel(filters.startDate, 'Any start date') }}
                  </UButton>
                  <template #content="{ close }">
                    <UCalendar
                      v-model="startDateValue"
                      month-controls
                      year-controls
                      @update:model-value="close()"
                    />
                  </template>
                </UPopover>
              </UFormField>

              <UFormField label="End Date">
                <UPopover>
                  <UButton
                    type="button"
                    color="neutral"
                    variant="outline"
                    icon="i-heroicons-calendar-days"
                    size="sm"
                    class="w-full justify-start"
                  >
                    {{ formatFilterDateLabel(filters.endDate, 'Any end date') }}
                  </UButton>
                  <template #content="{ close }">
                    <UCalendar
                      v-model="endDateValue"
                      month-controls
                      year-controls
                      @update:model-value="close()"
                    />
                  </template>
                </UPopover>
              </UFormField>
            </div>
          </div>
        </UCard>

        <div
          v-if="categoryBudgetContext"
          class="bp-accent-notice rounded-xl px-2.5 py-2"
        >
          <p class="text-xs text-primary-100/90">
            {{ categoryBudgetContext.name }}:
            {{ formatDollars(categoryBudgetContext.spent) }} of {{ formatDollars(categoryBudgetContext.budgetAmount) }}
            used this month ({{ Math.round(categoryBudgetContext.percentUsed) }}%).
          </p>
        </div>

        <UCard class="bp-surface-panel bp-accent-rail tx-list-panel">
          <div class="tx-summary-strip">
            <div class="tx-summary-item">
              <p class="tx-summary-label">Money out</p>
              <p class="tx-summary-value text-rose-300">{{ formatDollars(pageOutflowTotal) }}</p>
            </div>
            <div class="tx-summary-item">
              <p class="tx-summary-label">Money in</p>
              <p class="tx-summary-value text-emerald-300">{{ formatDollars(pageIncomeTotal) }}</p>
            </div>
            <div class="tx-summary-item">
              <p class="tx-summary-label">Net flow</p>
              <p class="tx-summary-value" :class="amountClass(pageNetTotal)">{{ formatDollars(pageNetTotal) }}</p>
            </div>
            <div class="tx-summary-item">
              <p class="tx-summary-label">Pending</p>
              <p class="tx-summary-value text-amber-300">{{ pendingCount }}</p>
            </div>
            <div class="tx-summary-item">
              <p class="tx-summary-label">Unverified</p>
              <p class="tx-summary-value" :class="unverifiedCount > 0 ? 'text-amber-300' : 'text-emerald-300'">{{ unverifiedCount }}</p>
            </div>
          </div>

          <div class="tx-table-wrap hidden lg:block">
            <UTable
              v-model:column-pinning="columnPinning"
              :data="displayedTransactions"
              :columns="columns"
              :on-contextmenu="openRowContextMenu"
              :loading="loading"
              sticky="header"
            >
              <template #date-cell="{ row }">
                <span class="text-[0.79rem] text-gray-300">{{ formatDate(row.original.date) }}</span>
              </template>
              <template #verified-cell="{ row }">
                <button
                  type="button"
                  class="tx-verify-btn"
                  :class="{ 'tx-verify-btn--checked': row.original.isVerified }"
                  :title="row.original.isVerified ? 'Verified — click to unverify' : 'Click to mark as verified'"
                  @click.stop="toggleVerified(row.original)"
                >
                  <UIcon :name="row.original.isVerified ? 'i-heroicons-check-circle-solid' : 'i-heroicons-check-circle'" class="h-4 w-4" />
                </button>
              </template>
              <template #description-cell="{ row }">
                <div class="tx-description-cell">
                  <span class="truncate text-[0.88rem] font-medium text-gray-100" :title="row.original.description">
                    {{ row.original.description }}
                  </span>
                  <div class="tx-description-meta">
                    <span v-if="row.original.simplefinId" class="tx-source-pill">
                      <UIcon name="i-heroicons-cloud" class="h-3 w-3" />
                      Synced
                    </span>
                    <UBadge v-if="row.original.isPending" color="warning" size="xs" variant="soft">Pending</UBadge>
                  </div>
                </div>
              </template>
              <template #note-cell="{ row }">
                <div v-if="editingNoteId === row.original.id" class="tx-note-inline" @click.stop>
                  <UInput
                    v-model="editingNoteValue"
                    size="xs"
                    class="tx-note-inline-input"
                    placeholder="Add a note..."
                    @keyup.enter="saveInlineNote(row.original)"
                    @keyup.escape="cancelEditNote"
                    @blur="saveInlineNote(row.original)"
                  />
                </div>
                <button
                  v-else
                  type="button"
                  class="tx-note-cell-btn"
                  @click.stop="startEditNote(row.original)"
                >
                  <span v-if="row.original.note" class="tx-note-text" :title="row.original.note">
                    {{ row.original.note }}
                  </span>
                  <span v-else class="tx-note-placeholder">
                    <UIcon name="i-heroicons-pencil-square" class="h-3 w-3" />
                    Add note
                  </span>
                </button>
              </template>
              <template #amount-cell="{ row }">
                <span class="text-[0.9rem] font-semibold tabular-nums" :class="amountClass(row.original.amount)">
                  {{ formatDollars(row.original.amount) }}
                </span>
              </template>
              <template #categoryName-cell="{ row }">
                <div class="tx-category-cell">
                  <span
                    v-if="row.original.categoryName"
                    class="truncate text-[0.82rem] text-gray-200"
                    :title="row.original.categoryName"
                  >{{ row.original.categoryName }}</span>
                  <USelect
                    v-else
                    :model-value="transactionCategoryValue(row.original)"
                    :items="categorySelectOptions"
                    class="tx-category-select"
                    :disabled="isAssigningCategory(row.original.id)"
                    @update:model-value="updateTransactionCategory(row.original, $event)"
                  />
                </div>
              </template>
              <template #accountName-cell="{ row }">
                <div class="text-[0.82rem]">
                  <p class="truncate text-gray-200" :title="row.original.accountName ?? 'Unknown account'">
                    {{ row.original.accountName ?? 'Unknown account' }}
                  </p>
                  <p v-if="row.original.accountOwnerName && !row.original.isOwnAccount" class="text-[0.7rem] text-gray-500">
                    Owner: {{ row.original.accountOwnerName }}
                  </p>
                </div>
              </template>
              <template #responsibility-cell="{ row }">
                <div v-if="row.original.isSharedAccount && row.original.amount < 0" class="tx-responsibility-cell">
                  <HouseholdSplit
                    :transaction-id="row.original.id"
                    :current-split-type="row.original.splitType"
                    :amount="row.original.amount"
                    @update:split-type="updateTransactionSplit(row.original, $event)"
                  />
                  <p class="tx-responsibility-note">
                    {{ responsibilityDetail(row.original) }}
                  </p>
                </div>
                <span v-else class="text-[0.76rem] text-gray-500">Personal</span>
              </template>
              <template #empty>
                <div class="py-10 text-center">
                  <p class="text-sm text-gray-400">No transactions match these filters. Try widening dates or clearing a filter.</p>
                </div>
              </template>
            </UTable>
            <p class="tx-context-hint">Right-click any row to edit or delete.</p>
          </div>

          <div class="space-y-3 lg:hidden">
            <template v-if="loading">
              <div v-for="item in 6" :key="item" class="h-28 animate-pulse rounded-xl bg-gray-800/80" />
            </template>

            <template v-else-if="hasTransactions">
              <article
                v-for="tx in displayedTransactions"
                :key="tx.id"
                class="bp-soft-card tx-mobile-card"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <button
                        type="button"
                        class="tx-verify-btn"
                        :class="{ 'tx-verify-btn--checked': tx.isVerified }"
                        :title="tx.isVerified ? 'Verified — click to unverify' : 'Click to mark as verified'"
                        @click.stop="toggleVerified(tx)"
                      >
                        <UIcon :name="tx.isVerified ? 'i-heroicons-check-circle-solid' : 'i-heroicons-check-circle'" class="h-4 w-4" />
                      </button>
                      <p class="truncate font-medium text-gray-100" :title="tx.description">{{ tx.description }}</p>
                    </div>
                    <div v-if="editingNoteId === tx.id" class="tx-note-inline mt-0.5" @click.stop>
                      <UInput
                        v-model="editingNoteValue"
                        size="xs"
                        class="tx-note-inline-input"
                        placeholder="Add a note..."
                        @keyup.enter="saveInlineNote(tx)"
                        @keyup.escape="cancelEditNote"
                        @blur="saveInlineNote(tx)"
                      />
                    </div>
                    <button
                      v-else
                      type="button"
                      class="tx-note-cell-btn mt-0.5"
                      @click.stop="startEditNote(tx)"
                    >
                      <span v-if="tx.note" class="truncate text-xs text-gray-400">{{ tx.note }}</span>
                      <span v-else class="tx-note-placeholder text-xs">
                        <UIcon name="i-heroicons-pencil-square" class="h-3 w-3" />
                        Add note
                      </span>
                    </button>
                    <div class="mt-1 flex flex-wrap items-center gap-2">
                      <UBadge :color="tx.amount >= 0 ? 'success' : 'warning'" size="xs" variant="soft">
                        {{ tx.amount >= 0 ? 'Inflow' : 'Outflow' }}
                      </UBadge>
                      <UBadge v-if="tx.isPending" color="warning" size="xs" variant="soft">Pending</UBadge>
                      <UIcon v-if="tx.simplefinId" name="i-heroicons-cloud" class="h-3.5 w-3.5 text-primary-300" title="Synced from bank" />
                    </div>
                  </div>
                  <p class="font-semibold tabular-nums" :class="amountClass(tx.amount)">
                    {{ formatDollars(tx.amount) }}
                  </p>
                </div>

                <dl class="mt-2.5 grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <dt class="text-gray-500">Date</dt>
                    <dd class="mt-1 text-gray-200">{{ formatDate(tx.date) }}</dd>
                  </div>
                  <div>
                    <dt class="text-gray-500">Category</dt>
                    <dd class="mt-1 text-gray-200">
                      <span v-if="tx.categoryName">{{ tx.categoryName }}</span>
                      <USelect
                        v-else
                        :model-value="transactionCategoryValue(tx)"
                        :items="categorySelectOptions"
                        class="tx-category-select tx-category-select-mobile"
                        :disabled="isAssigningCategory(tx.id)"
                        @update:model-value="updateTransactionCategory(tx, $event)"
                      />
                    </dd>
                  </div>
                  <div>
                    <dt class="text-gray-500">Account</dt>
                    <dd class="mt-1 text-gray-200">{{ tx.accountName ?? 'Unknown account' }}</dd>
                  </div>
                  <div v-if="hasSharedContext">
                    <dt class="text-gray-500">Responsibility</dt>
                    <dd class="mt-1 text-gray-200">{{ responsibilityLabel(tx) }}</dd>
                  </div>
                </dl>

                <div
                  v-if="hasSharedContext && tx.isSharedAccount && tx.amount < 0"
                  class="mt-2.5 rounded-lg border border-primary-900/60 bg-primary-950/20 p-2"
                >
                  <p class="mb-2 text-xs uppercase tracking-[0.12em] text-primary-300">Responsibility</p>
                  <div class="flex items-center justify-between gap-2">
                    <HouseholdSplit
                      :transaction-id="tx.id"
                      :current-split-type="tx.splitType"
                      :amount="tx.amount"
                      @update:split-type="updateTransactionSplit(tx, $event)"
                    />
                    <p class="text-[0.74rem] text-gray-300">{{ responsibilityDetail(tx) }}</p>
                  </div>
                </div>

                <div class="mt-2.5 flex flex-wrap gap-2">
                  <UButton size="xs" color="neutral" variant="soft" icon="i-heroicons-pencil-square" @click="openEditModal(tx)">
                    Edit
                  </UButton>
                  <UButton
                    v-if="tx.amount < 0"
                    size="xs"
                    color="neutral"
                    variant="soft"
                    icon="i-heroicons-arrow-path-rounded-square"
                    @click="openMarkAsRecurring(tx)"
                  >
                    Mark recurring
                  </UButton>
                  <UButton size="xs" color="error" variant="soft" icon="i-heroicons-trash" @click="confirmDelete(tx)">
                    Delete
                  </UButton>
                </div>
              </article>
            </template>

            <div v-else class="rounded-xl border border-dashed border-gray-700 px-3 py-5 text-center text-sm text-gray-400">
              No transactions match these filters. Try widening the date range or clearing a filter.
            </div>
          </div>

          <div v-if="totalPages > 1" class="mt-3 flex justify-center">
            <UPagination v-model:page="currentPage" :total="total" :items-per-page="limit" />
          </div>
        </UCard>
      </section>

      <aside class="tx-rail hidden xl:flex">
        <section class="tx-rail-panel tx-rail-panel-review">
          <p class="tx-rail-overline">Review queue</p>
          <p class="tx-rail-big">{{ unverifiedCount }}</p>
          <p class="tx-rail-copy">
            {{ unverifiedCount === 1 ? 'transaction needs review.' : 'transactions need review.' }}
          </p>
        </section>

        <section class="tx-rail-panel">
          <div class="tx-rail-heading">
            <p class="tx-rail-overline">{{ activeMonthLabel }}</p>
            <h2 class="tx-rail-title">Month summary</h2>
          </div>

          <dl class="tx-rail-stats">
            <div class="tx-rail-stat">
              <dt>Income</dt>
              <dd class="text-emerald-300">{{ formatDollars(pageIncomeTotal) }}</dd>
            </div>
            <div class="tx-rail-stat">
              <dt>Expenses</dt>
              <dd class="text-rose-300">{{ formatDollars(pageOutflowTotal) }}</dd>
            </div>
            <div class="tx-rail-stat">
              <dt>Net flow</dt>
              <dd :class="amountClass(pageNetTotal)">{{ formatDollars(pageNetTotal) }}</dd>
            </div>
          </dl>

          <div class="tx-rail-divider" />

          <p class="tx-rail-overline">Top spending categories</p>
          <ul class="tx-rail-categories">
            <li v-for="item in expenseBreakdown" :key="item.label" class="tx-rail-category-item">
              <span class="truncate" :title="item.label">{{ item.label }}</span>
              <span class="tabular-nums text-rose-300">{{ formatDollars(item.amount) }}</span>
            </li>
            <li v-if="expenseBreakdown.length === 0" class="tx-rail-empty">
              No outflow in this view.
            </li>
          </ul>
        </section>
      </aside>
    </div>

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

    <!-- Delete Confirmation Modal -->
    <UModal v-model:open="showDeleteModal" title="Delete Transaction">
      <template #body>
        <p class="text-gray-700 dark:text-gray-300">
          Are you sure you want to delete this transaction (<strong>{{ deletingTransaction?.description }}</strong>)?
          This will remove it from your account balance and budget totals.
        </p>
        <p v-if="deleteError" class="mt-2 text-red-500 text-sm">{{ deleteError }}</p>
        <div class="mt-3 flex justify-end gap-2">
          <UButton size="sm" variant="outline" @click="showDeleteModal = false">Cancel</UButton>
          <UButton size="sm" color="error" :loading="deleting" @click="deleteTransaction">Delete</UButton>
        </div>
      </template>
    </UModal>

    <UModal v-model:open="showRecurringModal" title="Mark as recurring" class="bp-modal-compact">
      <template #body>
        <form class="space-y-3" @submit.prevent="createRecurringSubscription">
          <UFormField label="Name" required>
            <UInput v-model="recurringForm.name" size="sm" />
          </UFormField>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UFormField label="Amount" required>
              <UInput v-model.number="recurringForm.amount" size="sm" type="number" min="0.01" step="0.01" />
            </UFormField>
            <UFormField label="Frequency" required>
              <USelect v-model="recurringForm.frequency" size="sm" :items="recurringFrequencyOptions" />
            </UFormField>
          </div>

          <UFormField label="Account" required>
            <USelect v-model="recurringForm.accountId" size="sm" :items="recurringAccountOptions" />
          </UFormField>

          <UFormField label="Category">
            <USelect v-model="recurringForm.categoryId" size="sm" :items="recurringCategoryOptions" />
          </UFormField>

          <p v-if="recurringError" class="text-sm text-red-500">{{ recurringError }}</p>

          <div class="flex justify-end gap-2">
            <UButton type="button" size="sm" variant="outline" color="neutral" @click="showRecurringModal = false">Cancel</UButton>
            <UButton type="submit" size="sm" :loading="creatingRecurring">Add Subscription</UButton>
          </div>
        </form>
      </template>
    </UModal>

    <div
      v-if="contextMenuOpen && contextMenuTransaction"
      ref="contextMenuRef"
      class="tx-context-menu hidden lg:block"
      :style="{ left: `${contextMenuX}px`, top: `${contextMenuY}px` }"
      @contextmenu.prevent
    >
      <button type="button" class="tx-context-item" @click="openEditFromContextMenu">
        <UIcon name="i-heroicons-pencil-square" class="h-4 w-4" />
        Edit transaction
      </button>
      <button
        v-if="canContextMarkRecurring"
        type="button"
        class="tx-context-item"
        @click="openMarkRecurringFromContextMenu"
      >
        <UIcon name="i-heroicons-arrow-path-rounded-square" class="h-4 w-4" />
        Mark as recurring
      </button>
      <button type="button" class="tx-context-item tx-context-item-danger" @click="openDeleteFromContextMenu">
        <UIcon name="i-heroicons-trash" class="h-4 w-4" />
        Delete transaction
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { parseDate, type DateValue } from '@internationalized/date'
import { onClickOutside, useEventListener } from '@vueuse/core'
import { buildGroupedLeafCategoryItems } from '../utils/categories'

definePageMeta({ middleware: 'auth', title: 'Transactions' })

const toast = useToast()
const route = useRoute()
const SELECT_CATEGORY_VALUE = '__select_category__'
const ALL_ACCOUNTS_VALUE = '__all_accounts__'
const ALL_CATEGORIES_VALUE = '__all_categories__'
const NO_RECURRING_CATEGORY_VALUE = '__no_recurring_category__'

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
  note: string | null
  isVerified: boolean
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
const showAdvancedFilters = ref(false)
const showPending = ref(true)
const displayedTransactions = computed(() =>
  showPending.value
    ? transactions.value
    : transactions.value.filter(tx => !tx.isPending),
)
const pendingCount = computed(() => transactions.value.filter(tx => tx.isPending).length)
const unverifiedCount = computed(() => transactions.value.filter(tx => !tx.isVerified).length)
const hasTransactions = computed(() => displayedTransactions.value.length > 0)
const pageOutflowTotal = computed(() =>
  Math.abs(
    displayedTransactions.value.reduce((sum, tx) => {
      if (tx.amount < 0) return sum + tx.amount
      return sum
    }, 0),
  ),
)
const pageIncomeTotal = computed(() =>
  displayedTransactions.value.reduce((sum, tx) => {
    if (tx.amount > 0) return sum + tx.amount
    return sum
  }, 0),
)
const pageNetTotal = computed(() => displayedTransactions.value.reduce((sum, tx) => sum + tx.amount, 0))
const shownRangeLabel = computed(() => {
  if (total.value === 0 || transactions.value.length === 0) return '0 of 0'

  const start = (currentPage.value - 1) * limit + 1
  const end = Math.min(start + transactions.value.length - 1, total.value)
  return `${start}-${end} of ${total.value}`
})

const activeMonthLabel = computed(() => {
  const sourceDate = filters.value.startDate || displayedTransactions.value[0]?.date || new Date().toISOString().slice(0, 10)
  const safeDate = sourceDate.includes('T') ? sourceDate : `${sourceDate}T00:00:00`
  const parsedDate = new Date(safeDate)
  if (Number.isNaN(parsedDate.getTime())) {
    return new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
  }

  return parsedDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
})

const expenseBreakdown = computed(() => {
  const grouped = new Map<string, number>()
  for (const transaction of displayedTransactions.value) {
    if (transaction.amount >= 0) continue
    const key = transaction.categoryName || 'Uncategorized'
    grouped.set(key, (grouped.get(key) ?? 0) + Math.abs(transaction.amount))
  }

  return [...grouped.entries()]
    .map(([label, amount]) => ({ label, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 9)
})

const columnPinning = ref<{ left?: string[]; right?: string[] }>({ right: ['amount'] })

const filters = ref({
  scope: 'all',
  accountId: ALL_ACCOUNTS_VALUE,
  categoryId: ALL_CATEGORIES_VALUE,
  startDate: '',
  endDate: '',
  search: '',
})
const hasSharedContext = computed(() =>
  accounts.value.some(account => account.visibility === 'shared' || account.visibility === 'balance_only'),
)

const advancedFilterCount = computed(() => {
  let count = 0
  if (filters.value.accountId !== ALL_ACCOUNTS_VALUE) count += 1
  if (filters.value.categoryId !== ALL_CATEGORIES_VALUE) count += 1
  if (filters.value.startDate) count += 1
  if (filters.value.endDate) count += 1
  return count
})
const advancedFilterLabel = computed(() => {
  if (showAdvancedFilters.value) return 'Hide filters'
  return advancedFilterCount.value > 0 ? `More filters (${advancedFilterCount.value})` : 'More filters'
})

const columns = computed(() => {
  const items: Array<Record<string, any>> = [
    {
      id: 'verified',
      header: '',
      meta: {
        class: {
          th: 'w-9 max-w-9',
          td: 'w-9 max-w-9',
        },
      },
    },
    {
      accessorKey: 'date',
      header: 'Date',
      meta: {
        class: {
          th: 'min-w-[6.7rem]',
        },
      },
    },
    {
      accessorKey: 'description',
      header: 'Description',
      meta: {
        class: {
          th: 'min-w-[14rem]',
        },
      },
    },
    {
      accessorKey: 'note',
      header: 'Note',
      meta: {
        class: {
          th: 'min-w-[10rem]',
        },
      },
    },
    {
      accessorKey: 'categoryName',
      header: 'Category',
      meta: {
        class: {
          th: 'min-w-[9rem]',
        },
      },
    },
    {
      accessorKey: 'accountName',
      header: 'Account',
      meta: {
        class: {
          th: 'min-w-[11.5rem]',
        },
      },
    },
  ]

  if (hasSharedContext.value) {
    items.push({
      id: 'responsibility',
      header: 'Responsibility',
      meta: {
        class: {
          th: 'min-w-[11rem]',
        },
      },
    })
  }

  items.push(
    {
      accessorKey: 'amount',
      header: 'Amount',
      meta: {
        class: {
          th: 'min-w-[7.8rem] text-right',
          td: 'text-right',
        },
      },
    },
  )

  return items
})

const scopeOptions = [
  { label: 'All', value: 'all' },
  { label: 'Shared', value: 'shared' },
  { label: 'Personal', value: 'personal' },
]

const accountFilterOptions = computed(() => [
  { label: 'All accounts', value: ALL_ACCOUNTS_VALUE },
  ...accounts.value.map((a) => ({ label: a.name, value: a.id })),
])

const categoryFilterOptions = computed(() => [
  [
    { label: 'All categories', value: ALL_CATEGORIES_VALUE },
    { label: 'Uncategorized', value: 'uncategorized' },
  ],
  ...buildGroupedLeafCategoryItems(categories.value),
])

const categorySelectOptions = computed(() =>
  buildGroupedLeafCategoryItems(categories.value, {
    emptyOption: { label: 'Select category', value: SELECT_CATEGORY_VALUE },
  }),
)

const recurringAccountOptions = computed(() =>
  accounts.value.map(account => ({ label: account.name, value: account.id })),
)

const recurringCategoryOptions = computed(() =>
  buildGroupedLeafCategoryItems(categories.value, {
    emptyOption: { label: 'No category', value: NO_RECURRING_CATEGORY_VALUE },
  }),
)

const recurringFrequencyOptions = [
  { label: 'Monthly', value: 'monthly' },
  { label: 'Weekly', value: 'weekly' },
  { label: 'Yearly', value: 'yearly' },
]

const categoryBudgetContext = ref<CategoryBudgetContext | null>(null)

// Add/Edit modal
const showModal = ref(false)
const editingTransaction = ref<Transaction | null>(null)
const submitError = ref('')

const assigningCategoryByTransactionId = ref<Record<string, boolean>>({})

// Delete modal
const showDeleteModal = ref(false)
const deletingTransaction = ref<Transaction | null>(null)
const deleting = ref(false)
const deleteError = ref('')
const contextMenuOpen = ref(false)
const contextMenuX = ref(0)
const contextMenuY = ref(0)
const contextMenuTransaction = ref<Transaction | null>(null)
const contextMenuRef = ref<HTMLElement | null>(null)
const showRecurringModal = ref(false)
const creatingRecurring = ref(false)
const recurringError = ref('')
const recurringSourceTransaction = ref<Transaction | null>(null)
const recurringForm = ref({
  name: '',
  amount: 0,
  frequency: 'monthly' as 'monthly' | 'weekly' | 'yearly',
  accountId: '',
  categoryId: NO_RECURRING_CATEGORY_VALUE,
})

function formatDollars(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value)
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00')
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function amountClass(amount: number): string {
  return amount >= 0 ? 'text-emerald-300' : 'text-rose-300'
}

function splitLabel(splitType: Transaction['splitType']): string {
  switch (splitType ?? 'equal') {
    case 'custom':
      return 'Custom'
    case 'mine':
      return 'Mine'
    case 'theirs':
      return 'Theirs'
    default:
      return '50/50'
  }
}

function responsibilityLabel(tx: Transaction): string {
  if (!(tx.isSharedAccount && tx.amount < 0)) return 'Personal'
  return splitLabel(tx.splitType)
}

function responsibilityDetail(tx: Transaction): string {
  const splitType = tx.splitType ?? 'equal'
  if (splitType === 'mine' || splitType === 'theirs') {
    return tx.assignedToName ? `Assigned to ${tx.assignedToName}` : 'Assigned manually'
  }
  if (splitType === 'custom') return 'Uses household custom split'
  return 'Shared evenly'
}

function closeRowContextMenu() {
  contextMenuOpen.value = false
  contextMenuTransaction.value = null
}

const canContextMarkRecurring = computed(() =>
  Boolean(contextMenuTransaction.value && contextMenuTransaction.value.amount < 0),
)

function openRowContextMenu(event: Event, row: { original: Transaction }) {
  const mouseEvent = event as MouseEvent
  mouseEvent.preventDefault()

  const width = 196
  const height = row.original.amount < 0 ? 136 : 96
  const padding = 10
  const maxX = window.innerWidth - width - padding
  const maxY = window.innerHeight - height - padding

  contextMenuTransaction.value = row.original
  contextMenuX.value = Math.max(padding, Math.min(mouseEvent.clientX, maxX))
  contextMenuY.value = Math.max(padding, Math.min(mouseEvent.clientY, maxY))
  contextMenuOpen.value = true
}

function openEditFromContextMenu() {
  if (!contextMenuTransaction.value) return
  const tx = contextMenuTransaction.value
  closeRowContextMenu()
  openEditModal(tx)
}

function openDeleteFromContextMenu() {
  if (!contextMenuTransaction.value) return
  const tx = contextMenuTransaction.value
  closeRowContextMenu()
  confirmDelete(tx)
}

function openMarkRecurringFromContextMenu() {
  if (!contextMenuTransaction.value) return
  const tx = contextMenuTransaction.value
  closeRowContextMenu()
  openMarkAsRecurring(tx)
}

function toDateValue(value: string): DateValue | undefined {
  if (!value) return undefined

  try {
    return parseDate(value)
  } catch {
    return undefined
  }
}

const startDateValue = computed<DateValue | undefined>({
  get: () => toDateValue(filters.value.startDate),
  set: (value) => {
    filters.value.startDate = value ? value.toString() : ''
  },
})

const endDateValue = computed<DateValue | undefined>({
  get: () => toDateValue(filters.value.endDate),
  set: (value) => {
    filters.value.endDate = value ? value.toString() : ''
  },
})

function formatFilterDateLabel(value: string, fallback: string): string {
  if (!value) return fallback
  const safeValue = value.includes('T') ? value : `${value}T00:00:00`
  const date = new Date(safeValue)
  if (Number.isNaN(date.getTime())) return fallback
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function transactionToForm(tx: Transaction) {
  return {
    description: tx.description,
    amount: tx.amount,
    date: tx.date,
    accountId: tx.accountId,
    categoryId: tx.categoryId,
    note: tx.note,
  }
}

function transactionCategoryValue(tx: Transaction): string {
  return tx.categoryId ?? SELECT_CATEGORY_VALUE
}

function normalizeSelectValue(value: unknown): string | null {
  if (typeof value === 'string') return value

  if (value && typeof value === 'object' && 'value' in value) {
    const candidate = (value as { value?: unknown }).value
    if (typeof candidate === 'string') return candidate
    return candidate != null ? String(candidate) : null
  }

  return value != null ? String(value) : null
}

function setAssigningCategory(transactionId: string, inProgress: boolean) {
  if (inProgress) {
    assigningCategoryByTransactionId.value[transactionId] = true
    return
  }

  delete assigningCategoryByTransactionId.value[transactionId]
}

function isAssigningCategory(transactionId: string): boolean {
  return Boolean(assigningCategoryByTransactionId.value[transactionId])
}

function clearFilters() {
  filters.value = {
    scope: 'all',
    accountId: ALL_ACCOUNTS_VALUE,
    categoryId: ALL_CATEGORIES_VALUE,
    startDate: '',
    endDate: '',
    search: '',
  }
  categoryBudgetContext.value = null
  loadTransactions(1)
}

async function loadCategoryBudgetContext() {
  if (filters.value.categoryId === ALL_CATEGORIES_VALUE || filters.value.categoryId === 'uncategorized') {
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
    if (filters.value.accountId !== ALL_ACCOUNTS_VALUE) params.accountId = filters.value.accountId
    if (filters.value.categoryId !== ALL_CATEGORIES_VALUE) params.categoryId = filters.value.categoryId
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

const editingNoteId = ref<string | null>(null)
const editingNoteValue = ref('')

function startEditNote(tx: Transaction) {
  editingNoteId.value = tx.id
  editingNoteValue.value = tx.note ?? ''
  nextTick(() => {
    const input = document.querySelector<HTMLInputElement>('.tx-note-inline-input input')
    input?.focus()
  })
}

function cancelEditNote() {
  editingNoteId.value = null
  editingNoteValue.value = ''
}

async function saveInlineNote(tx: Transaction) {
  const newNote = editingNoteValue.value.trim() || null
  const oldNote = tx.note
  if (newNote === oldNote) {
    cancelEditNote()
    return
  }
  tx.note = newNote
  cancelEditNote()
  try {
    await $fetch(`/api/transactions/${tx.id}`, {
      method: 'PUT',
      body: { note: newNote },
    })
  } catch {
    tx.note = oldNote
    toast.add({ title: 'Could not update note.', color: 'error' })
  }
}

async function toggleVerified(tx: Transaction) {
  const newValue = !tx.isVerified
  // Optimistic update
  tx.isVerified = newValue
  try {
    await $fetch(`/api/transactions/${tx.id}`, {
      method: 'PUT',
      body: { isVerified: newValue },
    })
  } catch {
    tx.isVerified = !newValue
    toast.add({ title: 'Could not update verification status.', color: 'error' })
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
      title: error?.data?.statusMessage ?? 'Could not update who pays for this transaction.',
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

function openMarkAsRecurring(tx: Transaction) {
  if (tx.amount >= 0) return

  recurringSourceTransaction.value = tx
  recurringError.value = ''
  recurringForm.value = {
    name: tx.description,
    amount: Math.abs(tx.amount),
    frequency: 'monthly',
    accountId: tx.accountId,
    categoryId: tx.categoryId ?? NO_RECURRING_CATEGORY_VALUE,
  }
  showRecurringModal.value = true
}

async function createRecurringSubscription() {
  if (!recurringSourceTransaction.value) return

  if (!recurringForm.value.name.trim()) {
    recurringError.value = 'Enter a subscription name.'
    return
  }

  if (!Number.isFinite(recurringForm.value.amount) || recurringForm.value.amount <= 0) {
    recurringError.value = 'Enter an amount greater than 0.'
    return
  }

  creatingRecurring.value = true
  recurringError.value = ''

  try {
    await $fetch('/api/subscriptions', {
      method: 'POST',
      body: {
        name: recurringForm.value.name.trim(),
        amount: recurringForm.value.amount,
        frequency: recurringForm.value.frequency,
        accountId: recurringForm.value.accountId,
        categoryId: recurringForm.value.categoryId === NO_RECURRING_CATEGORY_VALUE
          ? undefined
          : recurringForm.value.categoryId,
        isHousehold: recurringSourceTransaction.value.isSharedAccount || undefined,
      },
    })

    try {
      await $fetch('/api/subscriptions/dismiss-pattern', {
        method: 'POST',
        body: { merchantName: recurringSourceTransaction.value.description },
      })
    } catch {
      // Dismissal failure should not block subscription creation success.
    }

    showRecurringModal.value = false
    recurringSourceTransaction.value = null
    toast.add({ title: 'Subscription added' })
  } catch (error: unknown) {
    const e = error as { data?: { statusMessage?: string } }
    recurringError.value = e?.data?.statusMessage ?? 'Could not add this subscription. Try again.'
  } finally {
    creatingRecurring.value = false
  }
}

async function handleTransactionSubmit(data: {
  description: string
  amount: number
  date: string
  accountId: string
  categoryId: string | null
  note: string | null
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
    submitError.value = e?.data?.statusMessage ?? 'Could not save this transaction. Check the fields and try again.'
  }
}

async function updateTransactionCategory(tx: Transaction, nextValue: unknown) {
  const nextCategoryId = normalizeSelectValue(nextValue)
  if (!nextCategoryId || nextCategoryId === SELECT_CATEGORY_VALUE || nextCategoryId === tx.categoryId) return
  if (isAssigningCategory(tx.id)) return

  setAssigningCategory(tx.id, true)

  try {
    await $fetch(`/api/transactions/${tx.id}`, {
      method: 'PUT',
      body: { categoryId: nextCategoryId },
    })

    // Auto-learn: if this is a synced transaction, suggest a categorization rule
    if (tx.simplefinId) {
      try {
        const suggestion = await $fetch<{
          exists: boolean
          suggestion?: { pattern: string; categoryId: string; categoryName: string }
        }>('/api/categories/rules/suggest', {
          method: 'POST',
          body: { transactionId: tx.id, categoryId: nextCategoryId },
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
                    toast.add({ title: 'Could not save this auto-categorization rule.', color: 'error' })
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

    await loadTransactions(currentPage.value)
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    toast.add({
      title: e?.data?.statusMessage ?? 'Could not update the category. Try again.',
      color: 'error',
    })
  } finally {
    setAssigningCategory(tx.id, false)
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
    deleteError.value = e?.data?.statusMessage ?? 'Could not delete this transaction. Try again.'
  } finally {
    deleting.value = false
  }
}

watch(currentPage, (page) => loadTransactions(page))

watch(
  () => accounts.value,
  (rows) => {
    const containsShared = rows.some(
      account => account.visibility === 'shared' || account.visibility === 'balance_only',
    )
    if (!containsShared && filters.value.scope !== 'all') {
      filters.value.scope = 'all'
      loadTransactions(1)
    }
  },
)

watch(
  () => filters.value.categoryId,
  () => {
    loadCategoryBudgetContext()
  },
)

watch(showRecurringModal, (isOpen) => {
  if (isOpen) return
  recurringError.value = ''
  recurringSourceTransaction.value = null
})

onClickOutside(contextMenuRef, () => {
  closeRowContextMenu()
})

if (import.meta.client) {
  useEventListener(window, 'keydown', (event) => {
    if (event.key === 'Escape') closeRowContextMenu()
  })

  useEventListener(window, 'resize', () => {
    closeRowContextMenu()
  })

  useEventListener(window, 'scroll', () => {
    closeRowContextMenu()
  }, { passive: true })
}

onMounted(() => {
  if (typeof route.query.scope === 'string' && ['all', 'shared', 'personal'].includes(route.query.scope)) {
    filters.value.scope = route.query.scope
  }
  if (typeof route.query.accountId === 'string') {
    filters.value.accountId = route.query.accountId || ALL_ACCOUNTS_VALUE
  }
  if (typeof route.query.categoryId === 'string') {
    filters.value.categoryId = route.query.categoryId || ALL_CATEGORIES_VALUE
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

<style scoped>
.tx-page {
  width: 100%;
  padding: clamp(0.5rem, 1.4vw, 0.9rem) clamp(0.45rem, 1.2vw, 0.8rem) 1.1rem;
}

.tx-ledger-shell {
  display: grid;
  gap: clamp(0.65rem, 1.1vw, 0.95rem);
  align-items: start;
}

.tx-main {
  display: grid;
  gap: clamp(0.55rem, 1.1vw, 0.82rem);
  min-width: 0;
}

.tx-headline {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  align-items: flex-end;
  justify-content: space-between;
  padding: 0.1rem;
}

.tx-kicker {
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: color-mix(in oklch, var(--color-gray-400) 84%, var(--color-primary-200));
}

.tx-month-title {
  margin-top: 0.12rem;
  font-size: clamp(1.25rem, 1.8vw, 1.65rem);
  font-weight: 640;
  letter-spacing: -0.015em;
  color: var(--color-gray-100);
}

.tx-subtitle {
  margin-top: 0.18rem;
  max-width: 44rem;
  font-size: 0.75rem;
  color: var(--color-gray-400);
}

.tx-headline-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
  justify-content: flex-end;
}

.tx-range-pill {
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--color-gray-400);
  border-radius: 999px;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 90%, var(--color-primary-900) 8%);
  padding: 0.28rem 0.5rem;
}

.tx-toolbar-panel {
  position: relative;
  overflow: hidden;
}

.tx-toolbar-panel::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: color-mix(in oklch, var(--color-primary-500) 6%, transparent);
  opacity: 0.35;
}

.tx-toolbar-main {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  align-items: center;
}

.tx-search-input {
  flex: 1;
  min-width: min(36rem, 100%);
}

.tx-search-input :deep(input) {
  font-size: 0.84rem;
}

.tx-toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  justify-content: flex-end;
}

.tx-toolbar-secondary {
  margin-top: 0.62rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.62rem;
  align-items: center;
}

.tx-scope-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.tx-mini-label {
  font-size: 0.69rem;
  font-weight: 600;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: color-mix(in oklch, var(--color-gray-300) 84%, var(--color-primary-200));
}

.tx-scope-pills {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  border-radius: 999px;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 13%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 90%, var(--color-primary-900) 7%);
  padding: 0.2rem;
}

.tx-scope-pill {
  border-radius: 999px;
  transition: background-color 180ms ease, color 180ms ease;
}

.tx-scope-pill[data-active='true'] {
  background: color-mix(in oklch, var(--color-primary-500) 38%, var(--color-gray-900));
  color: color-mix(in oklch, var(--color-gray-100) 95%, var(--color-primary-100));
}

.tx-pending-toggle {
  border: 1px solid color-mix(in oklch, var(--color-amber-300) 30%, transparent);
  background: color-mix(in oklch, var(--color-amber-900) 20%, var(--color-gray-900));
}

.tx-range-label {
  margin-left: auto;
  font-size: 0.71rem;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--color-gray-500);
}

.tx-advanced {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.tx-advanced[data-open='true'] {
  grid-template-rows: 1fr;
}

.tx-advanced-inner {
  overflow: hidden;
}

.tx-list-panel {
  overflow: hidden;
}

.tx-summary-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.4rem, 1fr));
  gap: 0.42rem;
  margin-bottom: 0.68rem;
}

.tx-summary-item {
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 13%, transparent);
  border-radius: 0.62rem;
  background: color-mix(in oklch, var(--color-gray-900) 86%, var(--color-primary-700) 10%);
  padding: 0.42rem 0.52rem;
}

.tx-summary-label {
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--color-gray-400);
}

.tx-summary-value {
  margin-top: 0.12rem;
  font-size: 0.92rem;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.tx-table-wrap :deep([data-slot='root']) {
  border-radius: 0.9rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 88%, var(--color-primary-900) 12%);
}

.tx-table-wrap :deep([data-slot='thead']) {
  background: color-mix(in oklch, var(--color-gray-900) 88%, var(--color-primary-800) 7%);
  backdrop-filter: blur(8px);
}

.tx-table-wrap :deep([data-slot='th']) {
  border-bottom: 1px solid color-mix(in oklch, var(--color-gray-300) 13%, transparent);
  color: var(--color-gray-300);
  font-size: 0.64rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.tx-table-wrap :deep([data-slot='td']) {
  border-bottom: 1px solid color-mix(in oklch, var(--color-gray-300) 10%, transparent);
  padding-block: 0.34rem;
}

.tx-table-wrap :deep([data-slot='th']),
.tx-table-wrap :deep([data-slot='td']) {
  padding-inline: 0.5rem;
}

.tx-description-cell {
  min-width: 0;
}

.tx-category-cell {
  min-width: 0;
}

.tx-category-select {
  width: 100%;
  min-width: 9.8rem;
  max-width: 13.2rem;
}

.tx-category-select :deep([data-slot='trigger']) {
  min-height: 1.78rem;
  border-radius: 0.58rem;
  border-color: color-mix(in oklch, var(--color-gray-300) 18%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 84%, var(--color-primary-900) 10%);
  font-size: 0.77rem;
}

.tx-category-select :deep([data-slot='trigger'][data-state='open']) {
  border-color: color-mix(in oklch, var(--color-primary-400) 44%, var(--color-gray-300));
  background: color-mix(in oklch, var(--color-gray-900) 78%, var(--color-primary-800) 16%);
}

.tx-category-select :deep([data-slot='value']) {
  color: var(--color-gray-200);
}

.tx-category-select :deep([data-slot='icon']) {
  color: var(--color-gray-400);
}

.tx-category-select-mobile {
  min-width: 0;
  max-width: 100%;
  margin-top: 0.16rem;
}

.tx-description-meta {
  display: flex;
  align-items: center;
  gap: 0.32rem;
  margin-top: 0.22rem;
}

.tx-verify-btn {
  flex-shrink: 0;
  color: var(--color-gray-600);
  transition: color 0.15s ease;
  cursor: pointer;
  background: none;
  border: none;
  padding: 0;
  line-height: 1;
}

.tx-verify-btn:hover {
  color: var(--color-primary-300);
}

.tx-verify-btn--checked {
  color: var(--color-emerald-400);
}

.tx-verify-btn--checked:hover {
  color: var(--color-emerald-300);
}

.tx-note-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  border-radius: 999px;
  border: 1px solid color-mix(in oklch, var(--color-gray-500) 30%, transparent);
  background: color-mix(in oklch, var(--color-gray-800) 40%, transparent);
  color: var(--color-gray-400);
  font-size: 0.58rem;
  line-height: 1;
  letter-spacing: 0.02em;
  padding: 0.14rem 0.32rem;
  max-width: 16rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tx-note-text {
  display: block;
  font-size: 0.8rem;
  color: var(--color-gray-400);
  max-width: 18rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tx-note-cell-btn {
  display: flex;
  align-items: center;
  background: none;
  border: none;
  padding: 0.15rem 0.25rem;
  border-radius: 0.375rem;
  cursor: pointer;
  width: 100%;
  text-align: left;
  transition: background 0.15s;
}
.tx-note-cell-btn:hover {
  background: color-mix(in oklch, var(--color-gray-700) 40%, transparent);
}

.tx-note-placeholder {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--color-gray-600);
  font-size: 0.78rem;
  transition: color 0.15s;
}
.tx-note-cell-btn:hover .tx-note-placeholder {
  color: var(--color-gray-400);
}

.tx-note-inline {
  min-width: 8rem;
}
.tx-note-inline-input {
  width: 100%;
}

.tx-source-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  border-radius: 999px;
  border: 1px solid color-mix(in oklch, var(--color-primary-400) 38%, transparent);
  background: color-mix(in oklch, var(--color-primary-900) 32%, transparent);
  color: color-mix(in oklch, var(--color-primary-200) 82%, var(--color-gray-200));
  font-size: 0.58rem;
  line-height: 1;
  letter-spacing: 0.03em;
  padding: 0.14rem 0.32rem;
}

.tx-responsibility-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.25rem;
}

.tx-responsibility-note {
  font-size: 0.68rem;
  color: var(--color-gray-500);
  line-height: 1.25;
}

.tx-context-hint {
  margin-top: 0.4rem;
  font-size: 0.67rem;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--color-gray-500);
}

.tx-context-menu {
  position: fixed;
  z-index: 70;
  min-width: 12rem;
  border-radius: 0.7rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 16%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 89%, var(--color-primary-900) 11%);
  box-shadow: 0 20px 44px -26px color-mix(in oklch, black 88%, var(--color-primary-900));
  padding: 0.28rem;
}

.tx-context-item {
  width: 100%;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  border: 0;
  border-radius: 0.52rem;
  background: transparent;
  color: var(--color-gray-200);
  font-size: 0.8rem;
  padding: 0.5rem 0.58rem;
  text-align: left;
  transition: background-color 140ms ease, color 140ms ease;
}

.tx-context-item:hover {
  background: color-mix(in oklch, var(--color-gray-800) 90%, var(--color-primary-700) 14%);
}

.tx-context-item-danger {
  color: color-mix(in oklch, var(--color-rose-300) 85%, var(--color-gray-200));
}

.tx-context-item-danger:hover {
  background: color-mix(in oklch, var(--color-rose-900) 30%, var(--color-gray-900));
}

.tx-table-wrap :deep([data-slot='tbody'] > [data-slot='tr']:hover > [data-slot='td']) {
  background: color-mix(in oklch, var(--color-gray-900) 86%, var(--color-primary-700) 9%);
}

.tx-table-wrap :deep([data-slot='th'][data-pinned='right']),
.tx-table-wrap :deep([data-slot='td'][data-pinned='right']) {
  background: color-mix(in oklch, var(--color-gray-900) 82%, var(--color-primary-800) 10%);
  box-shadow: -1px 0 0 color-mix(in oklch, var(--color-gray-300) 16%, transparent);
}

.tx-mobile-card {
  border-color: color-mix(in oklch, var(--color-gray-300) 15%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 86%, var(--color-primary-800) 7%);
}

.tx-rail {
  position: sticky;
  top: 0.75rem;
  align-self: start;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.tx-rail-panel {
  border-radius: 0.72rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 16%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 88%, var(--color-primary-900) 12%);
  padding: 0.65rem;
}

.tx-rail-panel-review {
  border-left: 2px solid color-mix(in oklch, var(--color-primary-500) 74%, var(--color-gray-300));
}

.tx-rail-overline {
  font-size: 0.62rem;
  font-weight: 600;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--color-gray-500);
}

.tx-rail-big {
  margin-top: 0.28rem;
  font-size: 1.3rem;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  font-weight: 680;
  color: var(--color-gray-100);
}

.tx-rail-copy {
  margin-top: 0.3rem;
  font-size: 0.74rem;
  color: var(--color-gray-400);
  line-height: 1.35;
}

.tx-rail-heading {
  margin-bottom: 0.42rem;
}

.tx-rail-title {
  margin-top: 0.16rem;
  font-size: 0.93rem;
  font-weight: 620;
  color: var(--color-gray-100);
}

.tx-rail-stats {
  display: grid;
  gap: 0.34rem;
}

.tx-rail-stat {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.6rem;
  font-size: 0.76rem;
  color: var(--color-gray-300);
}

.tx-rail-stat dd {
  font-size: 0.8rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.tx-rail-divider {
  height: 1px;
  margin-block: 0.45rem;
  background: color-mix(in oklch, var(--color-gray-300) 18%, transparent);
}

.tx-rail-categories {
  margin-top: 0.34rem;
  display: grid;
  gap: 0.28rem;
}

.tx-rail-category-item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.6rem;
  font-size: 0.73rem;
  color: var(--color-gray-300);
}

.tx-rail-empty {
  font-size: 0.73rem;
  color: var(--color-gray-500);
}

@media (min-width: 80rem) {
  .tx-ledger-shell {
    grid-template-columns: minmax(0, 1fr) 17.8rem;
  }
}

@media (max-width: 67.99rem) {
  .tx-range-label {
    margin-left: 0;
  }
}

@media (max-width: 79.99rem) {
  .tx-subtitle {
    max-width: 60ch;
  }
}

@media (max-width: 47.99rem) {
  .tx-page {
    padding-inline: 0.4rem;
  }

  .tx-headline-actions {
    justify-content: flex-start;
  }
}
</style>
