<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'default', title: 'Settings' })

const { user, logout } = useAuth()
const toast = useToast()

interface LMStatus {
  connected: boolean
  lmUser?: {
    name?: string | null
    email?: string | null
  }
  lastSyncedAt?: string | null
  syncStatus: 'idle' | 'syncing' | 'error'
  errorMessage?: string | null
  accountCount?: number
}

interface CreditCardExtra {
  lmAccountId: number
  accountName: string
  balance: number
  interestRate: number | null
  peakBalance: number | null
}

const status = ref<LMStatus>({ connected: false, syncStatus: 'idle' })
const creditCards = ref<CreditCardExtra[]>([])

const loading = ref(true)
const connecting = ref(false)
const refreshing = ref(false)
const disconnecting = ref(false)

const apiKeyInput = ref('')
const aprDrafts = ref<Record<number, string | number>>({})
const savingAprForId = ref<number | null>(null)

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(value)
}

function formatPercentDecimal(value: number | null) {
  if (value == null) return ''
  return (value * 100).toFixed(2)
}

const lastSyncedLabel = computed(() => {
  if (!status.value.lastSyncedAt) return 'Never synced'

  const date = new Date(status.value.lastSyncedAt)
  if (Number.isNaN(date.getTime())) return 'Unknown'

  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
})

async function loadStatus() {
  status.value = await $fetch<LMStatus>('/api/lm/status')
}

async function loadCreditCards() {
  if (!status.value.connected) {
    creditCards.value = []
    aprDrafts.value = {}
    return
  }

  creditCards.value = await $fetch<CreditCardExtra[]>('/api/lm/account-extras')
  aprDrafts.value = Object.fromEntries(
    creditCards.value.map(card => [card.lmAccountId, formatPercentDecimal(card.interestRate)]),
  )
}

async function loadSettingsData() {
  loading.value = true

  try {
    await loadStatus()
    await loadCreditCards()
  } catch {
    toast.add({ title: 'Could not load settings data', color: 'error' })
  } finally {
    loading.value = false
  }
}

async function connectLunchMoney() {
  if (!apiKeyInput.value.trim()) {
    toast.add({ title: 'Enter your Lunch Money API key', color: 'warning' })
    return
  }

  connecting.value = true

  try {
    await $fetch('/api/lm/connect', {
      method: 'POST',
      body: {
        apiKey: apiKeyInput.value,
      },
    })

    apiKeyInput.value = ''
    await loadSettingsData()
    toast.add({ title: 'Lunch Money connected', color: 'success' })
  } catch (error: any) {
    toast.add({
      title: error?.data?.statusMessage ?? 'Could not connect Lunch Money',
      color: 'error',
    })
  } finally {
    connecting.value = false
  }
}

async function refreshCache(triggerPlaidSync = false) {
  refreshing.value = true

  try {
    await $fetch('/api/lm/refresh', {
      method: 'POST',
      body: {
        triggerPlaidSync,
      },
    })

    await loadSettingsData()
    toast.add({ title: triggerPlaidSync ? 'Plaid refresh requested' : 'Cache refreshed', color: 'success' })
  } catch (error: any) {
    toast.add({
      title: error?.data?.statusMessage ?? 'Could not refresh right now',
      color: 'error',
    })
  } finally {
    refreshing.value = false
  }
}

async function disconnectLunchMoney() {
  disconnecting.value = true

  try {
    await $fetch('/api/lm/disconnect', { method: 'POST' })
    await loadSettingsData()
    toast.add({ title: 'Lunch Money disconnected', color: 'success' })
  } catch (error: any) {
    toast.add({
      title: error?.data?.statusMessage ?? 'Could not disconnect Lunch Money',
      color: 'error',
    })
  } finally {
    disconnecting.value = false
  }
}

async function saveApr(card: CreditCardExtra) {
  const rawDraft = aprDrafts.value[card.lmAccountId]
  const raw = typeof rawDraft === 'number' ? String(rawDraft) : String(rawDraft ?? '')
  const trimmed = raw.trim()

  let ratePayload: number | null
  if (!trimmed) {
    ratePayload = null
  } else {
    const percent = Number(trimmed)
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      toast.add({ title: 'APR must be between 0 and 100', color: 'error' })
      return
    }

    ratePayload = percent / 100
  }

  savingAprForId.value = card.lmAccountId

  try {
    await $fetch('/api/lm/account-extras', {
      method: 'PUT',
      body: {
        lmAccountId: card.lmAccountId,
        interestRate: ratePayload,
      },
    })

    await loadCreditCards()
    toast.add({ title: `Saved APR for ${card.accountName}`, color: 'success' })
  } catch (error: any) {
    toast.add({
      title: error?.data?.statusMessage ?? 'Could not save APR',
      color: 'error',
    })
  } finally {
    savingAprForId.value = null
  }
}

onMounted(loadSettingsData)
</script>

<template>
  <div class="bp-page-shell bp-page-shell--compact space-y-4">
    <header class="bp-motion-reveal rounded-2xl border border-amber-700/40 bg-[color:var(--bp-surface)] p-4">
      <p class="text-[0.75rem] uppercase tracking-[0.12em] text-amber-200/70">Control Center</p>
      <h1 class="mt-1 text-xl font-semibold text-gray-100">Settings</h1>
      <p class="mt-1 text-sm text-gray-400">
        Manage your Lunch Money connection and card APR assumptions for debt projections.
      </p>
    </header>

    <section class="bp-motion-reveal bp-surface-panel rounded-xl p-4" style="--bp-enter-delay: 60ms">
      <div class="mb-3 flex items-center justify-between gap-2">
        <div>
          <p class="text-xs uppercase tracking-[0.1em] text-amber-200/70">Lunch Money</p>
          <h2 class="text-sm font-semibold text-gray-100">Connection</h2>
        </div>
        <UBadge :color="status.connected ? 'success' : 'neutral'" variant="soft" size="sm">
          {{ status.connected ? 'Connected' : 'Not connected' }}
        </UBadge>
      </div>

      <div v-if="loading" class="space-y-2">
        <USkeleton class="h-4 w-44" />
        <USkeleton class="h-9 w-full" />
      </div>

      <div v-else-if="!status.connected" class="space-y-3">
        <UAlert
          color="neutral"
          variant="soft"
          title="Connect your Lunch Money account"
          description="BudgetPulse reads accounts, transactions, and recurring items from Lunch Money."
        />

        <UFormField label="Lunch Money API key">
          <UInput
            v-model="apiKeyInput"
            type="password"
            placeholder="lm_live_..."
            autocomplete="off"
            size="sm"
          />
        </UFormField>

        <div class="flex flex-wrap gap-2">
          <UButton size="sm" icon="i-heroicons-link" :loading="connecting" @click="connectLunchMoney">
            Connect
          </UButton>
          <UButton
            size="sm"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-arrow-top-right-on-square"
            to="https://my.lunchmoney.app/settings"
            target="_blank"
          >
            Get API key
          </UButton>
        </div>
      </div>

      <div v-else class="space-y-3">
        <div class="grid gap-2 text-sm sm:grid-cols-2">
          <p class="text-gray-300">Connected as <span class="font-medium text-gray-100">{{ status.lmUser?.email || status.lmUser?.name }}</span></p>
          <p class="text-gray-300">Accounts cached: <span class="font-medium text-gray-100">{{ status.accountCount ?? 0 }}</span></p>
          <p class="text-gray-300">Last sync: <span class="font-medium text-gray-100">{{ lastSyncedLabel }}</span></p>
          <p class="text-gray-300">Status: <span class="font-medium text-gray-100 capitalize">{{ status.syncStatus }}</span></p>
        </div>

        <UAlert
          v-if="status.errorMessage"
          color="error"
          variant="soft"
          :description="status.errorMessage"
        />

        <div class="flex flex-wrap gap-2">
          <UButton size="sm" icon="i-heroicons-arrow-path" :loading="refreshing" @click="refreshCache(false)">
            Refresh Now
          </UButton>
          <UButton size="sm" variant="outline" color="neutral" :loading="refreshing" @click="refreshCache(true)">
            Trigger Plaid Sync
          </UButton>
          <UButton size="sm" color="error" variant="ghost" :loading="disconnecting" @click="disconnectLunchMoney">
            Disconnect
          </UButton>
        </div>
      </div>
    </section>

    <section
      class="bp-motion-reveal bp-surface-panel rounded-xl p-4"
      style="--bp-enter-delay: 120ms"
    >
      <div class="mb-3">
        <p class="text-xs uppercase tracking-[0.1em] text-amber-200/70">Debt Inputs</p>
        <h2 class="text-sm font-semibold text-gray-100">Credit Card APR Settings</h2>
        <p class="mt-1 text-xs text-gray-400">
          APR values are used by the Debt simulator. Leave blank to treat a card as 0% APR.
        </p>
      </div>

      <div v-if="!status.connected" class="text-sm text-gray-400">
        Connect Lunch Money first.
      </div>

      <div v-else-if="creditCards.length === 0" class="text-sm text-gray-400">
        No credit accounts in cache yet. Refresh after your Lunch Money accounts sync.
      </div>

      <div v-else class="space-y-2">
        <article
          v-for="card in creditCards"
          :key="card.lmAccountId"
          class="rounded-lg border border-amber-800/40 bg-amber-950/20 p-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-sm font-medium text-gray-100">{{ card.accountName }}</p>
              <p class="text-xs text-gray-400">
                Balance {{ formatMoney(card.balance) }}
                <template v-if="card.peakBalance != null">· Peak {{ formatMoney(card.peakBalance) }}</template>
              </p>
            </div>

            <div class="flex items-center gap-2">
              <UInput
                v-model="aprDrafts[card.lmAccountId]"
                size="xs"
                type="number"
                min="0"
                max="100"
                step="0.01"
                class="w-24"
              >
                <template #trailing>
                  <span class="text-xs text-gray-500">%</span>
                </template>
              </UInput>
              <UButton
                size="xs"
                :loading="savingAprForId === card.lmAccountId"
                @click="saveApr(card)"
              >
                Save
              </UButton>
            </div>
          </div>
        </article>
      </div>
    </section>

    <section class="bp-motion-reveal bp-surface-panel rounded-xl p-4" style="--bp-enter-delay: 180ms">
      <p class="text-xs uppercase tracking-[0.1em] text-amber-200/70">Account</p>
      <h2 class="text-sm font-semibold text-gray-100">Profile</h2>
      <p class="mt-1 text-sm text-gray-300">{{ user?.name }} · {{ user?.email }}</p>
      <UButton class="mt-3" size="sm" variant="soft" color="neutral" icon="i-heroicons-arrow-right-on-rectangle" @click="logout">
        Logout
      </UButton>
    </section>
  </div>
</template>
