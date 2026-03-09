<template>
  <div class="settings-page max-w-4xl mx-auto p-6 space-y-8">
    <h1 class="text-2xl font-bold">Settings</h1>

    <!-- Accounts Section -->
    <section>
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-semibold">Accounts</h2>
        <UButton icon="i-heroicons-plus" @click="openAddModal">Add Account</UButton>
      </div>

      <UCard v-if="accounts.length === 0">
        <p class="text-center text-gray-500 py-4">No accounts yet. Add your first account.</p>
      </UCard>

      <UTable v-else :data="accountRows" :columns="columns">
        <template #balance-cell="{ row }">
          <span>{{ formatDollars(row.original.balance) }}</span>
        </template>
        <template #creditLimit-cell="{ row }">
          <span>{{ row.original.creditLimit != null ? formatDollars(row.original.creditLimit) : '—' }}</span>
        </template>
        <template #interestRate-cell="{ row }">
          <span>{{ row.original.interestRate != null ? `${row.original.interestRate.toFixed(2)}%` : '—' }}</span>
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
    </section>

    <!-- Add / Edit Account Modal -->
    <UModal v-model:open="showModal" :title="editingAccount ? 'Edit Account' : 'Add Account'">
      <template #body>
        <form class="space-y-4" @submit.prevent="submitAccount">
          <UFormField label="Name" required>
            <UInput v-model="form.name" placeholder="e.g. Chase Checking" />
          </UFormField>

          <UFormField label="Type" required>
            <USelect
              v-model="form.type"
              :options="typeOptions"
              placeholder="Select type"
            />
          </UFormField>

          <UFormField label="Opening Balance ($)">
            <UInput v-model.number="form.balance" type="number" step="0.01" placeholder="0.00" />
          </UFormField>

          <template v-if="form.type === 'credit_card'">
            <UFormField label="Credit Limit ($)">
              <UInput v-model.number="form.creditLimit" type="number" step="0.01" placeholder="e.g. 5000.00" />
            </UFormField>

            <UFormField label="Interest Rate (% APR)">
              <UInput v-model.number="form.interestRate" type="number" step="0.01" placeholder="e.g. 19.99" />
            </UFormField>
          </template>

          <UFormField label="Visibility">
            <USelect
              v-model="form.visibility"
              :options="visibilityOptions"
            />
          </UFormField>

          <p v-if="formError" class="text-red-500 text-sm">{{ formError }}</p>

          <div class="flex justify-end gap-2 pt-2">
            <UButton type="button" variant="outline" @click="closeModal">Cancel</UButton>
            <UButton type="submit" :loading="submitting">
              {{ editingAccount ? 'Save Changes' : 'Add Account' }}
            </UButton>
          </div>
        </form>
      </template>
    </UModal>

    <!-- Delete Confirmation Modal -->
    <UModal v-model:open="showDeleteModal" title="Delete Account">
      <template #body>
        <p class="text-gray-700 dark:text-gray-300">
          Are you sure you want to delete <strong>{{ deletingAccount?.name }}</strong>? This cannot be undone.
        </p>
        <p class="mt-2 text-sm text-gray-600 dark:text-gray-400">
          This will also permanently remove transactions and recurring expenses tied to this account, and clear this account from subscriptions.
        </p>
        <p v-if="deleteError" class="mt-2 text-red-500 text-sm">{{ deleteError }}</p>
        <div class="flex justify-end gap-2 mt-4">
          <UButton variant="outline" @click="showDeleteModal = false">Cancel</UButton>
          <UButton color="error" :loading="deleting" @click="deleteAccount">Delete</UButton>
        </div>
      </template>
    </UModal>

    <!-- SimpleFIN Section -->
    <section>
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-semibold">Bank Sync (SimpleFIN)</h2>
      </div>

      <UCard>
        <div v-if="loadingSyncStatus" class="flex items-center gap-2 text-sm text-gray-500 py-1">
          <UIcon name="i-heroicons-arrow-path" class="size-4 animate-spin" />
          <span>Checking SimpleFIN connection...</span>
        </div>

        <template v-else>
        <!-- Disconnected state -->
        <div v-if="!syncStatus.connected" class="space-y-4">
          <p class="text-sm text-gray-500">
            Paste your SimpleFIN Setup Token below. Get one at
            <a href="https://beta-bridge.simplefin.org" target="_blank" class="text-amber-600 dark:text-amber-400 underline">beta-bridge.simplefin.org</a>.
          </p>
          <UFormField label="Setup Token">
            <UInput
              v-model="setupToken"
              type="password"
              placeholder="Paste your SimpleFIN setup token"
            />
          </UFormField>
          <p v-if="claimError" class="text-red-500 text-sm">{{ claimError }}</p>
          <div class="flex justify-end">
            <UButton :loading="claiming" @click="claimToken">Connect</UButton>
          </div>
        </div>

        <!-- Connected state -->
        <div v-else class="space-y-4">
          <div class="flex flex-wrap items-center gap-3">
            <UBadge color="success" variant="soft">Connected</UBadge>
            <span class="text-sm text-gray-500">
              Last synced: {{ formatLastSynced(syncStatus.lastSyncedAt) }}
            </span>
            <UBadge
              :color="syncStatusColor(syncStatus.syncStatus)"
              variant="soft"
            >
              {{ syncStatus.syncStatus }}
            </UBadge>
          </div>

          <p v-if="syncStatus.syncStatus === 'error' && syncStatus.errorMessage" class="text-red-500 text-sm">
            {{ syncStatus.errorMessage }}
          </p>

          <div class="flex gap-2">
            <UButton :loading="syncing" :disabled="syncing" icon="i-heroicons-arrow-path" @click="syncNow">
              Sync Transactions & Balances
            </UButton>
            <UButton color="error" variant="outline" @click="confirmDisconnect">
              Disconnect
            </UButton>
          </div>
          <p class="text-xs text-gray-500">
            Sync pulls latest transactions and updates balances for mapped accounts.
          </p>
        </div>
        </template>
      </UCard>
    </section>

    <!-- Account Mapping Section -->
    <section v-if="syncStatus.connected">
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-semibold">Account Mapping</h2>
        <UButton
          size="sm"
          variant="outline"
          icon="i-heroicons-arrow-path"
          :loading="loadingSimplefinAccounts"
          :disabled="loadingSimplefinAccounts"
          @click="loadSimplefinAccounts"
        >
          {{ hasLoadedSimplefinAccounts ? 'Refresh Accounts' : 'Load Accounts' }}
        </UButton>
      </div>
      <p class="text-sm text-gray-500 mb-4">Map your SimpleFIN bank accounts to BudgetPulse accounts.</p>
      <p class="text-xs text-gray-500 mb-4">Mapping does not auto-sync to save quota. Use "Sync Transactions & Balances" after finishing your mappings.</p>

      <UCard v-if="loadingSimplefinAccounts">
        <div class="flex items-center justify-center gap-2 text-sm text-gray-500 py-4">
          <UIcon name="i-heroicons-arrow-path" class="size-4 animate-spin" />
          <span>Loading SimpleFIN accounts...</span>
        </div>
      </UCard>

      <UCard v-else-if="!hasLoadedSimplefinAccounts">
        <div class="text-center py-4 space-y-3">
          <p class="text-sm text-gray-500">SimpleFIN accounts are not loaded yet.</p>
          <UButton size="sm" variant="soft" icon="i-heroicons-arrow-path" @click="loadSimplefinAccounts">
            Load Accounts
          </UButton>
        </div>
      </UCard>

      <UCard v-else-if="simplefinAccountsError">
        <p class="text-center text-red-500 py-4 text-sm">{{ simplefinAccountsError }}</p>
      </UCard>

      <UCard v-else-if="simplefinAccounts.length === 0">
        <p class="text-center text-gray-500 py-4">No SimpleFIN accounts found. Try syncing first.</p>
      </UCard>

      <div v-else class="space-y-3">
        <UCard v-for="sfAccount in simplefinAccounts" :key="sfAccount.id">
          <div class="flex flex-col sm:flex-row sm:items-center gap-4">
            <div class="flex-1 space-y-1">
              <div class="font-medium">{{ sfAccount.name }}</div>
              <div class="text-sm text-gray-500">{{ sfAccount.org.name || sfAccount.org.domain }}</div>
              <div class="flex items-center gap-2">
                <span class="text-sm">{{ formatDollars(sfAccount.balance) }}</span>
                <UBadge variant="soft" size="xs">{{ sfAccount.type }}</UBadge>
              </div>
            </div>

            <div v-if="!sfAccount.mapped" class="flex items-center gap-2 flex-wrap">
              <USelect
                :model-value="selectedMappingAccountId(sfAccount.id)"
                :items="accountSelectOptions"
                placeholder="Select account"
                class="min-w-40"
                :disabled="Boolean(mappingInProgress[sfAccount.id])"
                @update:model-value="updateMappingSelection(sfAccount.id, $event)"
              />
              <UButton
                size="sm"
                :loading="Boolean(mappingInProgress[sfAccount.id])"
                :disabled="!canMapAccount(sfAccount.id)"
                @click="mapAccount(sfAccount.id)"
              >
                Map
              </UButton>
              <UButton
                size="sm"
                variant="outline"
                :disabled="Boolean(mappingInProgress[sfAccount.id])"
                @click="mapAccountCreateNew(sfAccount.id)"
              >
                Create New
              </UButton>
            </div>

            <div v-else class="flex items-center gap-2">
              <span class="text-sm text-gray-600 dark:text-gray-400">
                Mapped to: <strong>{{ accountNameById(sfAccount.mappedAccountId) }}</strong>
              </span>
              <UButton
                size="sm"
                color="error"
                variant="outline"
                @click="sfAccount.mappedAccountId && unmapAccount(sfAccount)"
              >
                Unmap
              </UButton>
            </div>
          </div>
        </UCard>
      </div>
    </section>

    <!-- Categorization Rules Section -->
    <section>
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-semibold">Auto-Categorization Rules</h2>
      </div>
      <p class="text-sm text-gray-500 mb-4">Transactions matching these patterns will be automatically categorized during sync.</p>

      <UCard>
        <UTable v-if="categorizationRules.length > 0" :data="categorizationRules" :columns="rulesColumns">
          <template #actions-cell="{ row }">
            <UButton size="xs" color="error" variant="outline" icon="i-heroicons-trash" @click="deleteRule(row.original.id)">
              Delete
            </UButton>
          </template>
        </UTable>
        <p v-else class="text-center text-gray-500 py-4 text-sm">No rules yet.</p>

        <!-- Add rule form -->
        <div class="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
          <div class="flex flex-wrap items-end gap-3">
            <UFormField label="Pattern" class="flex-1 min-w-40">
              <UInput v-model="newRule.pattern" placeholder="e.g. AMAZON" />
            </UFormField>
            <UFormField label="Category" class="flex-1 min-w-40">
              <USelect
                v-model="newRule.categoryId"
                :options="categorySelectOptions"
                placeholder="Select category"
              />
            </UFormField>
            <UButton :loading="addingRule" @click="addRule">Save Rule</UButton>
          </div>
          <p v-if="ruleError" class="text-red-500 text-sm mt-2">{{ ruleError }}</p>
        </div>
      </UCard>
    </section>

    <!-- Disconnect Confirmation Modal -->
    <UModal v-model:open="showDisconnectModal" title="Disconnect SimpleFIN">
      <template #body>
        <p class="text-gray-700 dark:text-gray-300">
          Are you sure you want to disconnect SimpleFIN? Your existing transactions will remain, but automatic sync will stop.
        </p>
        <p v-if="disconnectError" class="mt-2 text-red-500 text-sm">{{ disconnectError }}</p>
        <div class="flex justify-end gap-2 mt-4">
          <UButton variant="outline" @click="showDisconnectModal = false">Cancel</UButton>
          <UButton color="error" :loading="disconnecting" @click="disconnect">Disconnect</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

const toast = useToast()

// ---- Accounts ----

interface Account {
  id: string
  name: string
  type: 'checking' | 'savings' | 'credit_card'
  balance: number
  creditLimit: number | null
  interestRate: number | null
  visibility: string
  simplefinId?: string | null
}

const accounts = ref<Account[]>([])

const columns = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'type', header: 'Type' },
  { accessorKey: 'balance', header: 'Balance' },
  { accessorKey: 'creditLimit', header: 'Credit Limit' },
  { accessorKey: 'interestRate', header: 'Interest Rate' },
  { id: 'actions', header: '' },
]

const typeOptions = [
  { label: 'Checking', value: 'checking' },
  { label: 'Savings', value: 'savings' },
  { label: 'Credit Card', value: 'credit_card' },
]

const visibilityOptions = [
  { label: 'Private', value: 'private' },
  { label: 'Shared', value: 'shared' },
  { label: 'Balance Only', value: 'balance_only' },
]

const accountRows = computed(() =>
  accounts.value.map((a) => ({
    ...a,
    type: typeOptions.find((t) => t.value === a.type)?.label ?? a.type,
  })),
)

const showModal = ref(false)
const editingAccount = ref<Account | null>(null)
const submitting = ref(false)
const formError = ref('')

const defaultForm = () => ({
  name: '',
  type: 'checking' as string,
  balance: 0,
  creditLimit: null as number | null,
  interestRate: null as number | null,
  visibility: 'private',
})

const form = ref(defaultForm())

const showDeleteModal = ref(false)
const deletingAccount = ref<Account | null>(null)
const deleting = ref(false)
const deleteError = ref('')

function formatDollars(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value)
}

function openAddModal() {
  editingAccount.value = null
  form.value = defaultForm()
  formError.value = ''
  showModal.value = true
}

function openEditModal(account: Account) {
  editingAccount.value = account
  form.value = {
    name: account.name,
    type: account.type,
    balance: account.balance,
    creditLimit: account.creditLimit,
    interestRate: account.interestRate,
    visibility: account.visibility,
  }
  formError.value = ''
  showModal.value = true
}

function closeModal() {
  showModal.value = false
}

async function submitAccount() {
  formError.value = ''
  if (!form.value.name.trim()) {
    formError.value = 'Name is required.'
    return
  }
  submitting.value = true
  try {
    const payload: Record<string, unknown> = {
      name: form.value.name.trim(),
      type: form.value.type,
      balance: form.value.balance ?? 0,
      visibility: form.value.visibility,
    }
    if (form.value.type === 'credit_card') {
      if (form.value.creditLimit != null) payload.creditLimit = form.value.creditLimit
      if (form.value.interestRate != null) payload.interestRate = form.value.interestRate
    }

    if (editingAccount.value) {
      const updated = await $fetch<Account>(`/api/accounts/${editingAccount.value.id}`, {
        method: 'PUT',
        body: payload,
      })
      const idx = accounts.value.findIndex((a) => a.id === updated.id)
      if (idx !== -1) accounts.value[idx] = updated
    } else {
      const created = await $fetch<Account>('/api/accounts', {
        method: 'POST',
        body: payload,
      })
      accounts.value.push(created)
    }
    showModal.value = false
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    formError.value = e?.data?.statusMessage ?? 'An error occurred.'
  } finally {
    submitting.value = false
  }
}

function confirmDelete(account: Account) {
  deletingAccount.value = account
  deleteError.value = ''
  showDeleteModal.value = true
}

async function deleteAccount() {
  if (!deletingAccount.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    const deletedAccountId = deletingAccount.value.id
    await $fetch(`/api/accounts/${deletedAccountId}`, { method: 'DELETE' })
    accounts.value = accounts.value.filter((a) => a.id !== deletedAccountId)
    markSimplefinAccountUnmappedByMappedAccountId(deletedAccountId)
    showDeleteModal.value = false
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    deleteError.value = e?.data?.statusMessage ?? 'An error occurred.'
  } finally {
    deleting.value = false
  }
}

async function loadAccounts() {
  try {
    accounts.value = await $fetch<Account[]>('/api/accounts')
  } catch {
    accounts.value = []
  }
}

// ---- SimpleFIN Connection ----

interface SyncStatus {
  connected: boolean
  lastSyncedAt: string | null
  syncStatus: 'idle' | 'syncing' | 'error'
  errorMessage: string | null
}

interface SyncResult {
  synced: number
  updated: number
  skipped: number
  categorized: number
}

interface MapAccountResponse extends Account {
  syncTriggered: boolean
  syncError: string | null
}

interface UnmapResponse {
  success: boolean
  accountId: string
  simplefinAccountId: string | null
}

interface SimplefinAccount {
  id: string
  name: string
  org: { domain: string; name?: string }
  type: 'checking' | 'savings' | 'credit_card'
  balance: number
  currency: string
  mapped: boolean
  mappedAccountId?: string
}

const syncStatus = ref<SyncStatus>({
  connected: false,
  lastSyncedAt: null,
  syncStatus: 'idle',
  errorMessage: null,
})
const loadingSyncStatus = ref(true)
const simplefinAccounts = ref<SimplefinAccount[]>([])
const loadingSimplefinAccounts = ref(false)
const hasLoadedSimplefinAccounts = ref(false)
const simplefinAccountsError = ref('')
const mappingSelections = ref<Record<string, string>>({})
const mappingInProgress = ref<Record<string, boolean>>({})

const setupToken = ref('')
const claiming = ref(false)
const claimError = ref('')

const syncing = ref(false)

const showDisconnectModal = ref(false)
const disconnecting = ref(false)
const disconnectError = ref('')

function formatLastSynced(dateStr: string | null): string {
  if (!dateStr) return 'Never'
  const d = new Date(dateStr)
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function syncStatusColor(status: string): 'success' | 'warning' | 'error' | 'neutral' {
  if (status === 'syncing') return 'warning'
  if (status === 'error') return 'error'
  return 'neutral'
}

async function loadSyncStatus() {
  loadingSyncStatus.value = true
  try {
    syncStatus.value = await $fetch<SyncStatus>('/api/sync/status')
  } catch {
    syncStatus.value = { connected: false, lastSyncedAt: null, syncStatus: 'idle', errorMessage: null }
  } finally {
    loadingSyncStatus.value = false
  }
}

async function loadSimplefinAccounts() {
  if (!syncStatus.value.connected) {
    simplefinAccounts.value = []
    hasLoadedSimplefinAccounts.value = false
    simplefinAccountsError.value = ''
    return
  }
  loadingSimplefinAccounts.value = true
  simplefinAccountsError.value = ''
  try {
    simplefinAccounts.value = await $fetch<SimplefinAccount[]>('/api/sync/accounts')
    hasLoadedSimplefinAccounts.value = true
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    simplefinAccountsError.value = e?.data?.statusMessage ?? 'Failed to load SimpleFIN accounts.'
    simplefinAccounts.value = []
    hasLoadedSimplefinAccounts.value = true
  } finally {
    loadingSimplefinAccounts.value = false
  }
}

async function claimToken() {
  if (!setupToken.value.trim()) return
  claiming.value = true
  claimError.value = ''
  try {
    await $fetch('/api/sync/claim-token', {
      method: 'POST',
      body: { setupToken: setupToken.value.trim() },
    })
    setupToken.value = ''
    await loadSyncStatus()
    simplefinAccounts.value = []
    hasLoadedSimplefinAccounts.value = false
    simplefinAccountsError.value = ''
    toast.add({ title: 'Connected to SimpleFIN', color: 'success' })
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    claimError.value = e?.data?.statusMessage ?? 'Failed to connect. Check your token and try again.'
  } finally {
    claiming.value = false
  }
}

async function syncNow() {
  syncing.value = true
  try {
    const result = await $fetch<SyncResult>('/api/sync/now', { method: 'POST' })
    await Promise.all([loadSyncStatus(), loadAccounts()])
    refreshSimplefinBalancesFromMappedAccounts()
    toast.add({
      title: `Synced ${result.synced} transactions, updated ${result.updated}`,
      color: 'success',
    })
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Sync failed', color: 'error' })
  } finally {
    syncing.value = false
  }
}

function confirmDisconnect() {
  disconnectError.value = ''
  showDisconnectModal.value = true
}

async function disconnect() {
  disconnecting.value = true
  disconnectError.value = ''
  try {
    await $fetch('/api/sync/connection', { method: 'DELETE' })
    showDisconnectModal.value = false
    simplefinAccounts.value = []
    hasLoadedSimplefinAccounts.value = false
    simplefinAccountsError.value = ''
    await loadSyncStatus()
    toast.add({ title: 'Disconnected from SimpleFIN', color: 'neutral' })
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    disconnectError.value = e?.data?.statusMessage ?? 'Failed to disconnect.'
  } finally {
    disconnecting.value = false
  }
}

// ---- Account Mapping ----

const accountSelectOptions = computed(() =>
  accounts.value.map((a) => ({ label: a.name, value: a.id })),
)

function setMappingInProgress(simplefinAccountId: string, inProgress: boolean) {
  mappingInProgress.value[simplefinAccountId] = inProgress
}

function selectedMappingAccountId(simplefinAccountId: string): string {
  return mappingSelections.value[simplefinAccountId] ?? ''
}

function updateMappingSelection(simplefinAccountId: string, value: unknown) {
  if (typeof value === 'string') {
    mappingSelections.value[simplefinAccountId] = value
    return
  }

  if (value && typeof value === 'object' && 'value' in value) {
    const candidate = (value as { value?: unknown }).value
    mappingSelections.value[simplefinAccountId] = typeof candidate === 'string'
      ? candidate
      : (candidate != null ? String(candidate) : '')
    return
  }

  mappingSelections.value[simplefinAccountId] = value != null ? String(value) : ''
}

function canMapAccount(simplefinAccountId: string): boolean {
  return selectedMappingAccountId(simplefinAccountId).length > 0 && !mappingInProgress.value[simplefinAccountId]
}

function upsertAccount(next: Account) {
  const idx = accounts.value.findIndex(a => a.id === next.id)
  if (idx === -1) {
    accounts.value.push(next)
  } else {
    accounts.value[idx] = next
  }
}

function markSimplefinAccountMapped(simplefinAccountId: string, mappedAccountId: string) {
  simplefinAccounts.value = simplefinAccounts.value.map((account) => {
    if (account.id !== simplefinAccountId) return account
    return {
      ...account,
      mapped: true,
      mappedAccountId,
    }
  })
}

function markSimplefinAccountUnmapped(simplefinAccountId: string) {
  simplefinAccounts.value = simplefinAccounts.value.map((account) => {
    if (account.id !== simplefinAccountId) return account
    return {
      ...account,
      mapped: false,
      mappedAccountId: undefined,
    }
  })
}

function markSimplefinAccountUnmappedByMappedAccountId(accountId: string) {
  simplefinAccounts.value = simplefinAccounts.value.map((account) => {
    if (account.mappedAccountId !== accountId) return account
    return {
      ...account,
      mapped: false,
      mappedAccountId: undefined,
    }
  })
}

function refreshSimplefinBalancesFromMappedAccounts() {
  simplefinAccounts.value = simplefinAccounts.value.map((sfAccount) => {
    if (!sfAccount.mappedAccountId) return sfAccount
    const mappedAccount = accounts.value.find(a => a.id === sfAccount.mappedAccountId)
    if (!mappedAccount) return sfAccount
    return {
      ...sfAccount,
      balance: mappedAccount.balance,
    }
  })
}

function simplefinAccountPayload(simplefinAccountId: string) {
  const sfAccount = simplefinAccounts.value.find(account => account.id === simplefinAccountId)
  if (!sfAccount) return undefined
  return {
    id: sfAccount.id,
    name: sfAccount.name,
    org: sfAccount.org,
    type: sfAccount.type,
    balance: sfAccount.balance,
  }
}

function accountNameById(id?: string): string {
  if (!id) return '—'
  return accounts.value.find((a) => a.id === id)?.name ?? id
}

async function mapAccount(simplefinAccountId: string) {
  const budgetpulseAccountId = selectedMappingAccountId(simplefinAccountId)
  if (!budgetpulseAccountId) return
  setMappingInProgress(simplefinAccountId, true)
  try {
    const result = await $fetch<MapAccountResponse>('/api/sync/map', {
      method: 'POST',
      body: { simplefinAccountId, budgetpulseAccountId, skipSync: true },
    })
    upsertAccount(result)
    markSimplefinAccountMapped(simplefinAccountId, result.id)
    mappingSelections.value[simplefinAccountId] = ''

    if (result.syncTriggered) {
      await Promise.all([loadSyncStatus(), loadAccounts()])
      refreshSimplefinBalancesFromMappedAccounts()
    }

    if (result.syncTriggered && result.syncError) {
      toast.add({ title: `Mapped, but sync failed: ${result.syncError}`, color: 'warning' })
    } else if (result.syncTriggered) {
      toast.add({ title: 'Account mapped and synced', color: 'success' })
    } else {
      toast.add({ title: 'Account mapped. Run Sync Now when you finish mapping.', color: 'success' })
    }
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Mapping failed', color: 'error' })
  } finally {
    setMappingInProgress(simplefinAccountId, false)
  }
}

async function mapAccountCreateNew(simplefinAccountId: string) {
  setMappingInProgress(simplefinAccountId, true)
  try {
    const result = await $fetch<MapAccountResponse>('/api/sync/map', {
      method: 'POST',
      body: {
        simplefinAccountId,
        createNew: true,
        skipSync: true,
        simplefinAccount: simplefinAccountPayload(simplefinAccountId),
      },
    })
    upsertAccount(result)
    markSimplefinAccountMapped(simplefinAccountId, result.id)
    mappingSelections.value[simplefinAccountId] = ''

    if (result.syncTriggered) {
      await Promise.all([loadSyncStatus(), loadAccounts()])
      refreshSimplefinBalancesFromMappedAccounts()
    }

    if (result.syncTriggered && result.syncError) {
      toast.add({ title: `Mapped, but sync failed: ${result.syncError}`, color: 'warning' })
    } else if (result.syncTriggered) {
      toast.add({ title: 'Account created, mapped, and synced', color: 'success' })
    } else {
      toast.add({ title: 'Account created and mapped. Run Sync Now when you finish mapping.', color: 'success' })
    }
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Failed to create and map account', color: 'error' })
  } finally {
    setMappingInProgress(simplefinAccountId, false)
  }
}

async function unmapAccount(sfAccount: SimplefinAccount) {
  if (!sfAccount.mappedAccountId) return
  try {
    const result = await $fetch<UnmapResponse>('/api/sync/unmap', {
      method: 'POST',
      body: { accountId: sfAccount.mappedAccountId },
    })

    accounts.value = accounts.value.map((account) => {
      if (account.id !== result.accountId) return account
      return {
        ...account,
        simplefinId: null,
      }
    })

    markSimplefinAccountUnmapped(result.simplefinAccountId ?? sfAccount.id)
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Unmap failed', color: 'error' })
  }
}

// ---- Categorization Rules ----

interface CategorizationRule {
  id: string
  pattern: string
  categoryId: string
  categoryName: string
  createdAt: string
}

interface Category {
  id: string
  name: string
}

const categorizationRules = ref<CategorizationRule[]>([])
const categories = ref<Category[]>([])
const addingRule = ref(false)
const ruleError = ref('')
const newRule = ref({ pattern: '', categoryId: '' })

const rulesColumns = [
  { accessorKey: 'pattern', header: 'Pattern' },
  { accessorKey: 'categoryName', header: 'Category' },
  { id: 'actions', header: '' },
]

const categorySelectOptions = computed(() =>
  categories.value.map((c) => ({ label: c.name, value: c.id })),
)

async function loadCategorizationRules() {
  try {
    categorizationRules.value = await $fetch<CategorizationRule[]>('/api/categories/rules')
  } catch {
    categorizationRules.value = []
  }
}

async function loadCategories() {
  try {
    categories.value = await $fetch<Category[]>('/api/categories')
  } catch {
    categories.value = []
  }
}

async function addRule() {
  if (!newRule.value.pattern.trim() || !newRule.value.categoryId) {
    ruleError.value = 'Pattern and category are required.'
    return
  }
  addingRule.value = true
  ruleError.value = ''
  try {
    await $fetch('/api/categories/rules', {
      method: 'POST',
      body: { pattern: newRule.value.pattern.trim(), categoryId: newRule.value.categoryId },
    })
    newRule.value = { pattern: '', categoryId: '' }
    await loadCategorizationRules()
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    ruleError.value = e?.data?.statusMessage ?? 'Failed to add rule.'
  } finally {
    addingRule.value = false
  }
}

async function deleteRule(id: string) {
  try {
    await $fetch(`/api/categories/rules/${id}`, { method: 'DELETE' })
    await loadCategorizationRules()
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Failed to delete rule', color: 'error' })
  }
}

onMounted(async () => {
  await Promise.all([loadAccounts(), loadSyncStatus(), loadCategories(), loadCategorizationRules()])
})
</script>

<style scoped>
.settings-page :deep(button:not(:disabled)) {
  cursor: pointer;
}

.settings-page :deep(button:disabled) {
  cursor: not-allowed;
}
</style>
