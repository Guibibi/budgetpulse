<template>
  <div class="settings-page">
    <header class="settings-hero">
      <div class="settings-hero__content">
        <p class="settings-kicker">Control center</p>
        <h1 class="settings-title">Settings</h1>
        <p class="settings-subtitle">
          Manage accounts, household settings, and bank sync in one place.
        </p>
      </div>
      <dl class="settings-metrics" aria-label="Settings summary">
        <div class="settings-metric">
          <dt>Accounts</dt>
          <dd>{{ accounts.length }}</dd>
        </div>
        <div class="settings-metric">
          <dt>Categories</dt>
          <dd>{{ categories.length }}</dd>
        </div>
        <div class="settings-metric">
          <dt>Sync</dt>
          <dd>{{ syncStatus.connected ? 'Connected' : 'Offline' }}</dd>
        </div>
      </dl>
    </header>

    <nav class="settings-nav" aria-label="Jump to setting section">
      <a href="#accounts">Accounts</a>
      <a href="#household">Household</a>
      <a href="#sync">Sync & Mapping</a>
      <a href="#categories">Categories</a>
      <a href="#rules">Rules</a>
    </nav>

    <div class="settings-sections">
      <!-- Accounts Section -->
      <section id="accounts" class="settings-section">
        <div class="section-header">
          <div>
            <p class="section-kicker">Money sources</p>
            <h2 class="section-title">Accounts</h2>
            <p class="section-copy">Add the checking, savings, and credit accounts your budget depends on.</p>
          </div>
          <UButton icon="i-heroicons-plus" size="sm" @click="openAddModal">Add Account</UButton>
        </div>

        <UCard v-if="accounts.length === 0" class="settings-card">
          <p class="py-3 text-center text-gray-500">No accounts yet. Add your first account to get started.</p>
        </UCard>

        <div v-else class="settings-table-shell">
          <UTable :data="accountRows" :columns="columns">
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
                <UButton
                  size="xs"
                  variant="outline"
                  icon="i-heroicons-pencil"
                  :disabled="!row.original.isOwn"
                  @click="openEditModal(row.original)"
                >
                  Edit
                </UButton>
                <UButton
                  size="xs"
                  color="error"
                  variant="outline"
                  icon="i-heroicons-trash"
                  :disabled="!row.original.isOwn"
                  @click="confirmDelete(row.original)"
                >
                  Delete
                </UButton>
              </div>
            </template>
          </UTable>
        </div>
      </section>

      <!-- Household Section -->
      <section id="household" class="settings-section">
        <div class="section-header">
          <div>
            <p class="section-kicker">Shared planning</p>
            <h2 class="section-title">Household</h2>
            <p class="section-copy">Manage members, account visibility, and shared expense defaults.</p>
          </div>
          <UBadge v-if="household" variant="soft" :color="isOwner ? 'primary' : 'neutral'">
            {{ isOwner ? 'Owner' : 'Partner' }}
          </UBadge>
        </div>

        <UCard class="settings-card">
          <template v-if="household">
          <div class="household-layout">
            <section class="household-block household-block--identity">
              <div class="household-block__header">
                <h3 class="household-heading">Household Name</h3>
                <div class="household-header-actions">
                  <p class="household-role">
                    Role: <strong class="capitalize">{{ user?.role }}</strong>
                  </p>
                  <UButton
                    size="xs"
                    variant="outline"
                    color="neutral"
                    :icon="isHouseholdPanelOpen('identity') ? 'i-heroicons-chevron-up-20-solid' : 'i-heroicons-chevron-down-20-solid'"
                    @click="toggleHouseholdPanel('identity')"
                  >
                    {{ isHouseholdPanelOpen('identity') ? 'Collapse' : 'Expand' }}
                  </UButton>
                </div>
              </div>
              <div class="household-panel" :class="{ 'is-open': isHouseholdPanelOpen('identity') }">
                <div class="household-panel__inner">
                  <div class="household-name-row">
                    <UFormField label="Name" class="household-name-field">
                      <UInput
                        v-model="householdNameDraft"
                        size="sm"
                        class="flex-1"
                        :disabled="!isOwner"
                      />
                    </UFormField>
                    <UButton
                      class="household-save-btn"
                      :disabled="!isOwner || householdNameDraft.trim() === household.name"
                      :loading="savingHouseholdName"
                      @click="saveHouseholdName"
                    >
                      Save
                    </UButton>
                  </div>
                </div>
              </div>
            </section>

            <section class="household-block household-block--accounts">
              <div class="household-block__header">
                <h3 class="household-heading">Account Visibility</h3>
                <div class="household-header-actions">
                  <p class="household-muted">Choose who can view each account.</p>
                  <UButton
                    size="xs"
                    variant="outline"
                    color="neutral"
                    :icon="isHouseholdPanelOpen('accounts') ? 'i-heroicons-chevron-up-20-solid' : 'i-heroicons-chevron-down-20-solid'"
                    @click="toggleHouseholdPanel('accounts')"
                  >
                    {{ isHouseholdPanelOpen('accounts') ? 'Collapse' : 'Expand' }}
                  </UButton>
                </div>
              </div>
              <div class="household-panel" :class="{ 'is-open': isHouseholdPanelOpen('accounts') }">
                <div class="household-panel__inner">
                  <div class="household-account-list">
                    <div
                      v-for="account in accounts"
                      :key="account.id"
                      class="household-account-row"
                    >
                      <div class="min-w-0">
                        <p class="household-account-name">
                          {{ account.name }}
                          <span v-if="account.ownerName && !account.isOwn" class="text-xs text-gray-500">· {{ account.ownerName }}</span>
                        </p>
                        <p class="household-account-meta">{{ account.type.replace('_', ' ') }}</p>
                      </div>
                      <USelect
                        :model-value="account.visibility"
                        :items="visibilityOptions"
                        size="sm"
                        :disabled="!account.isOwn"
                        class="w-40"
                        @update:model-value="onAccountVisibilityChange(account.id, $event)"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section class="household-block household-block--people">
              <div class="household-block__header">
                <h3 class="household-heading">People</h3>
                <div class="household-header-actions">
                  <UButton
                    size="xs"
                    variant="outline"
                    color="neutral"
                    :icon="isHouseholdPanelOpen('people') ? 'i-heroicons-chevron-up-20-solid' : 'i-heroicons-chevron-down-20-solid'"
                    @click="toggleHouseholdPanel('people')"
                  >
                    {{ isHouseholdPanelOpen('people') ? 'Collapse' : 'Expand' }}
                  </UButton>
                  <UButton v-if="isOwner" size="sm" icon="i-heroicons-plus" @click="showInviteModal = true">
                    Invite Partner
                  </UButton>
                </div>
              </div>

              <div class="household-panel" :class="{ 'is-open': isHouseholdPanelOpen('people') }">
                <div class="household-panel__inner">
                  <div class="household-subgrid">
                    <div class="household-subpanel">
                      <p class="household-subheading">Members</p>
                      <div class="household-list">
                        <div
                          v-for="member in members"
                          :key="member.id"
                          class="household-list-row"
                        >
                          <div class="min-w-0">
                            <p class="household-list-name">
                              {{ member.name }} <span v-if="member.id === user?.id" class="text-xs text-gray-500">(you)</span>
                            </p>
                            <p class="household-list-meta">{{ member.email }}</p>
                          </div>
                          <div class="flex items-center gap-2">
                            <UBadge variant="soft" size="xs" class="capitalize">{{ member.role }}</UBadge>
                            <UButton
                              v-if="isOwner && member.role === 'partner'"
                              size="xs"
                              color="error"
                              variant="outline"
                              @click="removeMemberFromHousehold(member.id)"
                            >
                              Remove
                            </UButton>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div v-if="isOwner" class="household-subpanel">
                      <p class="household-subheading">Pending Invitations</p>
                      <div
                        v-if="invitations.length === 0"
                        class="household-empty-state"
                      >
                        No pending invitations.
                      </div>
                      <div v-else class="household-list">
                        <div
                          v-for="invitation in invitations"
                          :key="invitation.id"
                          class="household-list-row"
                        >
                          <div class="min-w-0">
                            <p class="household-list-name">{{ invitation.email }}</p>
                            <p class="household-list-meta">Expires {{ formatDateTime(invitation.expiresAt) }}</p>
                          </div>
                          <div class="flex gap-2">
                            <UButton size="xs" variant="outline" @click="copyInviteLink(invitation.inviteUrl)">Copy Link</UButton>
                            <UButton size="xs" color="error" variant="outline" @click="revokeHouseholdInvitation(invitation.id)">Revoke</UButton>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section class="household-block household-block--split">
              <div class="household-block__header">
                <h3 class="household-heading">Split Defaults</h3>
                <div class="household-header-actions">
                  <p class="household-muted">Set one default split, then override categories only when needed.</p>
                  <UButton
                    size="xs"
                    variant="outline"
                    color="neutral"
                    :icon="isHouseholdPanelOpen('split') ? 'i-heroicons-chevron-up-20-solid' : 'i-heroicons-chevron-down-20-solid'"
                    @click="toggleHouseholdPanel('split')"
                  >
                    {{ isHouseholdPanelOpen('split') ? 'Collapse' : 'Expand' }}
                  </UButton>
                </div>
              </div>

              <div class="household-panel" :class="{ 'is-open': isHouseholdPanelOpen('split') }">
                <div class="household-panel__inner">
                  <div class="split-panel">
                    <div class="split-row split-row--global">
                      <div class="split-row__label">
                        <p class="split-name">Global Default</p>
                        <p class="split-note">Used when a category does not have its own split.</p>
                      </div>
                      <div class="split-row__controls">
                        <USelect
                          v-model="splitGlobal.splitType"
                          :items="splitTypeOptions"
                          size="sm"
                          aria-label="Global split default"
                          class="split-select"
                        />
                        <div v-if="splitGlobal.splitType === 'custom'" class="split-percent">
                          <span>Owner</span>
                          <UInput
                            v-model.number="splitGlobal.customPercentage"
                            size="sm"
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            aria-label="Global owner percentage"
                            class="split-percent__input"
                          />
                          <span>%</span>
                        </div>
                      </div>
                    </div>

                    <div class="split-overrides">
                      <div class="split-overrides__header">
                        <h4>Category Overrides</h4>
                        <div class="split-overrides__header-right">
                          <span>{{ visibleSplitCategoryOverrides.length }} / {{ splitCategoryOverrides.length }}</span>
                          <UButton
                            size="xs"
                            variant="outline"
                            color="neutral"
                            :icon="splitOverridesExpanded ? 'i-heroicons-chevron-up-20-solid' : 'i-heroicons-chevron-down-20-solid'"
                            @click="splitOverridesExpanded = !splitOverridesExpanded"
                          >
                            {{ splitOverridesExpanded ? 'Hide' : 'Show' }}
                          </UButton>
                        </div>
                      </div>

                      <div class="household-panel split-overrides__panel" :class="{ 'is-open': splitOverridesExpanded }">
                        <div class="household-panel__inner">
                          <div class="split-overrides__controls">
                            <UInput
                              v-model="splitOverrideSearch"
                              size="sm"
                              class="split-overrides__search"
                              icon="i-heroicons-magnifying-glass-20-solid"
                              placeholder="Search categories"
                            />
                            <UCheckbox v-model="splitOverridesCustomOnly" label="Custom only" />
                            <UBadge variant="soft" color="neutral">{{ customSplitOverrideCount }} custom</UBadge>
                          </div>

                          <div class="split-overrides__list">
                            <div v-if="visibleSplitCategoryOverrides.length === 0" class="split-overrides__empty">
                              No categories match these filters.
                            </div>
                            <div
                              v-for="override in visibleSplitCategoryOverrides"
                              v-else
                              :key="override.categoryId"
                              class="split-row"
                            >
                              <p class="split-name">{{ override.categoryName }}</p>
                              <div class="split-row__controls">
                                <USelect
                                  v-model="override.splitType"
                                  :items="splitTypeOptions"
                                  size="sm"
                                  :aria-label="`${override.categoryName} split default`"
                                  class="split-select"
                                />
                                <div v-if="override.splitType === 'custom'" class="split-percent">
                                  <span>Owner</span>
                                  <UInput
                                    v-model.number="override.customPercentage"
                                    size="sm"
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="1"
                                    :aria-label="`${override.categoryName} owner percentage`"
                                    class="split-percent__input"
                                  />
                                  <span>%</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div class="flex justify-end">
                      <UButton :loading="savingSplitDefaults" @click="saveSplitDefaults">Save Split Settings</UButton>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section v-if="!isOwner" class="household-block household-block--leave">
              <UButton color="error" variant="outline" :loading="leavingHousehold" @click="leaveCurrentHousehold">
                Leave Household
              </UButton>
            </section>
          </div>
        </template>

        <template v-else>
          <div class="space-y-3">
            <p class="text-sm text-gray-500">
              You currently have a personal household only.
            </p>
            <p class="text-sm text-gray-500">
              Invite a partner from this section to start shared budgeting.
            </p>
            <UButton size="sm" icon="i-heroicons-arrow-path" @click="() => fetchHousehold()">Refresh</UButton>
          </div>
          </template>
        </UCard>
      </section>

    <!-- Add / Edit Account Modal -->
    <UModal v-model:open="showModal" :title="editingAccount ? 'Edit Account' : 'Add Account'" class="bp-modal-form">
      <template #body>
        <form class="space-y-3" @submit.prevent="submitAccount">
          <UFormField label="Name" required>
            <UInput v-model="form.name" size="sm" placeholder="e.g. Chase Checking" />
          </UFormField>

          <UFormField label="Type" required>
            <USelect
              v-model="form.type"
              size="sm"
              :items="typeOptions"
              placeholder="Choose account type"
            />
          </UFormField>

          <UFormField label="Current Balance ($)">
            <UInput v-model.number="form.balance" size="sm" type="number" step="0.01" placeholder="0.00" />
          </UFormField>

          <template v-if="form.type === 'credit_card'">
            <UFormField label="Credit Limit ($)">
              <UInput v-model.number="form.creditLimit" size="sm" type="number" step="0.01" placeholder="e.g. 5000.00" />
            </UFormField>

            <UFormField label="Interest Rate (% APR)">
              <UInput v-model.number="form.interestRate" size="sm" type="number" step="0.01" placeholder="e.g. 19.99" />
            </UFormField>
          </template>

          <UFormField label="Visibility">
            <USelect
              v-model="form.visibility"
              size="sm"
              :items="visibilityOptions"
            />
          </UFormField>

          <p v-if="formError" class="text-red-500 text-sm">{{ formError }}</p>

          <div class="flex justify-end gap-2 pt-2">
            <UButton type="button" size="sm" variant="outline" @click="closeModal">Cancel</UButton>
            <UButton type="submit" size="sm" :loading="submitting">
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
          This will also permanently remove transactions and recurring charges tied to this account, and unlink it from subscriptions.
        </p>
        <p v-if="deleteError" class="mt-2 text-red-500 text-sm">{{ deleteError }}</p>
        <div class="flex justify-end gap-2 mt-4">
          <UButton size="sm" variant="outline" @click="showDeleteModal = false">Cancel</UButton>
          <UButton size="sm" color="error" :loading="deleting" @click="deleteAccount">Delete</UButton>
        </div>
      </template>
    </UModal>

    <!-- Sync + Mapping Section -->
    <section id="sync" class="settings-section">
      <div class="section-header">
        <div>
          <p class="section-kicker">Connected banks</p>
          <h2 class="section-title">Bank Sync & Account Mapping</h2>
          <p class="section-copy">Connect SimpleFIN, map each account, then sync transactions and balances.</p>
        </div>
      </div>

      <UCard class="settings-card sync-workspace-card">
        <div v-if="loadingSyncStatus" class="flex items-center gap-2 text-sm text-gray-500 py-1">
          <UIcon name="i-heroicons-arrow-path" class="size-4 animate-spin" />
          <span>Checking your SimpleFIN connection...</span>
        </div>

        <template v-else>
          <div v-if="!syncStatus.connected" class="sync-connect">
            <p class="text-sm text-gray-500">
              Paste your SimpleFIN Setup Token below. Get one at
              <a href="https://beta-bridge.simplefin.org" target="_blank" class="text-amber-600 dark:text-amber-400 underline">beta-bridge.simplefin.org</a>.
            </p>
            <UFormField label="Setup Token">
              <UInput
                v-model="setupToken"
                size="sm"
                type="password"
                placeholder="Paste your SimpleFIN setup token"
              />
            </UFormField>
            <p v-if="claimError" class="text-red-500 text-sm">{{ claimError }}</p>
            <div class="flex justify-end">
              <UButton size="sm" :loading="claiming" @click="claimToken">Connect</UButton>
            </div>
          </div>
          <div v-else class="sync-workflow">
            <div class="sync-status-row">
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

            <div class="sync-actions">
              <UButton size="sm" :loading="syncing" :disabled="syncing" icon="i-heroicons-arrow-path" @click="syncNow">
                Sync Transactions & Balances
              </UButton>
              <UButton
                color="error"
                variant="outline"
                size="sm"
                @click="confirmDisconnect"
              >
                Disconnect
              </UButton>
            </div>

            <p class="text-xs text-gray-500">
              Map your accounts first, then run sync to import transactions and refresh balances.
            </p>

            <div class="sync-mapping-shell">
              <div class="sync-mapping-header">
                <div>
                  <h3 class="sync-mapping-title">Account Mapping</h3>
                  <p class="sync-mapping-copy">Link each imported bank account to the matching BudgetPulse account.</p>
                </div>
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

              <div v-if="loadingSimplefinAccounts" class="sync-mapping-state">
                <UIcon name="i-heroicons-arrow-path" class="size-4 animate-spin" />
                <span>Loading SimpleFIN accounts...</span>
              </div>

              <div v-else-if="!hasLoadedSimplefinAccounts" class="sync-mapping-state sync-mapping-state--idle">
                <p>Your SimpleFIN accounts are not loaded yet.</p>
                <UButton size="sm" variant="soft" icon="i-heroicons-arrow-path" @click="loadSimplefinAccounts">
                  Load Accounts
                </UButton>
              </div>

              <p v-else-if="simplefinAccountsError" class="sync-mapping-state sync-mapping-state--error">
                {{ simplefinAccountsError }}
              </p>

              <p v-else-if="simplefinAccounts.length === 0" class="sync-mapping-state sync-mapping-state--empty">
                No SimpleFIN accounts found yet. Run a sync first.
              </p>

              <div v-else class="sync-mapping-list">
                <div v-if="mappedSimplefinAccounts.length > 0" class="sync-mapping-summary">
                  <p class="sync-mapping-summary__title">Mapped accounts</p>
                  <div class="sync-mapping-summary__list">
                    <p
                      v-for="mappedAccount in mappedSimplefinAccounts"
                      :key="`mapped-${mappedAccount.id}`"
                      class="sync-mapping-summary__item"
                    >
                      <span>{{ mappedAccount.name }}</span>
                      <UIcon name="i-heroicons-arrow-right-16-solid" class="size-3.5" />
                      <strong>{{ mappedInternalAccountName(mappedAccount) }}</strong>
                    </p>
                  </div>
                </div>

                <article
                  v-for="sfAccount in simplefinAccounts"
                  :key="sfAccount.id"
                  class="sync-mapping-row"
                >
                  <div class="sync-mapping-row__meta">
                    <p class="sync-mapping-row__name">{{ sfAccount.name }}</p>
                    <p class="sync-mapping-row__institution">{{ sfAccount.org.name || sfAccount.org.domain }}</p>
                    <div class="sync-mapping-row__balance">
                      <span>{{ formatDollars(sfAccount.balance) }}</span>
                      <UBadge variant="soft" size="xs">{{ sfAccount.type }}</UBadge>
                    </div>
                  </div>

                  <div v-if="!sfAccount.mapped" class="sync-mapping-row__controls">
                    <USelect
                      :model-value="selectedMappingAccountId(sfAccount.id)"
                      :items="accountSelectOptions"
                      size="sm"
                      placeholder="Select account"
                      class="sync-mapping-select"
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
                      Create account
                    </UButton>
                  </div>

                  <div v-else class="sync-mapping-row__mapped">
                    <span class="sync-mapping-row__mapped-label">
                      Mapped to: <strong>{{ mappedInternalAccountName(sfAccount) }}</strong>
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
                </article>
              </div>
            </div>
          </div>
        </template>
      </UCard>
    </section>

    <!-- Categories Section -->
    <section id="categories" class="settings-section">
      <div class="section-header">
        <div>
          <p class="section-kicker">Classification</p>
          <h2 class="section-title">Categories</h2>
          <p class="section-copy">Organize spending so your reports stay clear and useful.</p>
        </div>
        <UButton icon="i-heroicons-plus" size="sm" color="warning" @click="openCategoryEditor()">
          Add Category
        </UButton>
      </div>
      <p class="text-sm text-gray-500 mb-3">Create category groups and sub-categories. Only leaf categories can be assigned to transactions.</p>

      <UCard class="settings-card categories-card">
          <div v-if="categories.length === 0" class="py-3 text-center text-sm text-gray-500">
          No categories yet. Add one to start organizing transactions.
          </div>

        <div v-else class="categories-ledger">
          <div class="categories-toolbar">
            <UInput
              v-model="categorySearch"
              size="sm"
              class="categories-toolbar__search"
              icon="i-heroicons-magnifying-glass-20-solid"
              placeholder="Search categories or groups"
            />
            <UCheckbox v-model="leafOnlyView" label="Leaf categories only" />
            <UBadge variant="soft" color="neutral">
              {{ visibleCategoryCount }} shown
            </UBadge>
          </div>

          <div class="categories-table-shell">
            <table class="categories-table">
              <thead>
                <tr>
                  <th>Display Name</th>
                  <th>Group</th>
                  <th>Budget / Month</th>
                  <th>Essential</th>
                  <th>Shared</th>
                  <th>Assignable</th>
                  <th class="categories-table__actions-head">Actions</th>
                </tr>
              </thead>
              <tbody v-if="categoryDisplayRows.length > 0">
                <tr
                  v-for="row in categoryDisplayRows"
                  :key="row.key"
                  :class="[
                    'categories-row',
                    `categories-row--${row.kind}`,
                  ]"
                >
                  <td v-if="row.kind === 'section'" colspan="7" class="categories-section-row">
                    {{ row.label }}
                  </td>

                  <template v-else>
                    <td>
                      <div class="categories-name-wrap">
                        <p
                          :class="[
                            'categories-name',
                            {
                              'categories-name--group': row.kind === 'parent',
                              'categories-name--child': row.kind === 'child',
                            },
                          ]"
                        >
                          {{ row.category.name }}
                        </p>
                        <p class="categories-meta">
                          <template v-if="row.kind === 'parent'">
                            {{ row.totalChildren }} sub-categories
                          </template>
                          <template v-else-if="row.kind === 'child'">
                            Nested under {{ row.groupName }}
                          </template>
                          <template v-else>
                            Standalone leaf category
                          </template>
                        </p>
                      </div>
                    </td>
                    <td>
                      <span class="categories-cell-muted">
                        {{
                          row.kind === 'parent'
                            ? 'Group'
                            : row.kind === 'child'
                              ? row.groupName
                              : 'Ungrouped'
                        }}
                      </span>
                    </td>
                    <td>
                      <span class="categories-cell-value">
                        {{ formatDollars(row.category.budgetAmount / 100) }}
                      </span>
                    </td>
                    <td>
                      <span :class="['categories-pill', row.category.isEssential ? 'is-on' : 'is-off']">
                        {{ row.category.isEssential ? 'Yes' : 'No' }}
                      </span>
                    </td>
                    <td>
                      <span :class="['categories-pill', row.category.isHousehold ? 'is-on' : 'is-off']">
                        {{ row.category.isHousehold ? 'Yes' : 'No' }}
                      </span>
                    </td>
                    <td>
                      <span :class="['categories-pill', row.category.isAssignable ? 'is-on' : 'is-off']">
                        {{ row.category.isAssignable ? 'Yes' : 'No' }}
                      </span>
                    </td>
                    <td class="categories-actions-cell">
                      <div class="categories-actions">
                        <UButton size="xs" variant="outline" icon="i-heroicons-pencil" @click="openCategoryEditor(row.category)">
                          Edit
                        </UButton>
                        <UButton size="xs" color="error" variant="outline" icon="i-heroicons-trash" @click="openCategoryDelete(row.category)">
                          Delete
                        </UButton>
                      </div>
                    </td>
                  </template>
                </tr>
              </tbody>
              <tbody v-else>
                <tr>
                  <td colspan="7" class="categories-empty-state">
                    No categories match these filters.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </UCard>
    </section>

    <!-- Categorization Rules Section -->
    <section id="rules" class="settings-section">
      <div class="section-header">
        <div>
          <p class="section-kicker">Automation</p>
          <h2 class="section-title">Auto-Categorization Rules</h2>
          <p class="section-copy">Create keyword rules that automatically categorize synced transactions.</p>
        </div>
      </div>
      <p class="text-sm text-gray-500 mb-3">When a transaction description matches a rule pattern, it will be categorized automatically during sync.</p>

      <UCard class="settings-card">
        <UTable v-if="categorizationRules.length > 0" :data="categorizationRules" :columns="rulesColumns">
          <template #actions-cell="{ row }">
            <UButton size="xs" color="error" variant="outline" icon="i-heroicons-trash" @click="deleteRule(row.original.id)">
              Delete
            </UButton>
          </template>
        </UTable>
        <p v-else class="py-3 text-center text-sm text-gray-500">No rules yet. Add one below.</p>

        <!-- Add rule form -->
        <div class="mt-3 border-t border-gray-200 pt-3 dark:border-gray-700">
          <div class="flex flex-wrap items-end gap-3">
            <UFormField label="Pattern" class="flex-1 min-w-40">
              <UInput v-model="newRule.pattern" size="sm" placeholder="e.g. STARBUCKS" />
            </UFormField>
            <UFormField label="Category" class="flex-1 min-w-40">
              <USelect
                v-model="newRule.categoryId"
                size="sm"
                :items="categorySelectOptions"
                placeholder="Select category"
              />
            </UFormField>
            <UButton size="sm" :loading="addingRule" @click="addRule">Save Rule</UButton>
          </div>
          <p v-if="ruleError" class="text-red-500 text-sm mt-2">{{ ruleError }}</p>
        </div>
      </UCard>
    </section>

    <UModal v-model:open="showCategoryModal" :title="editingCategoryId ? 'Edit Category' : 'Add Category'" class="bp-modal-form">
      <template #body>
        <form class="space-y-3" @submit.prevent="saveCategory">
          <UFormField label="Name" required>
            <UInput v-model="categoryForm.name" size="sm" placeholder="e.g. Restaurants" />
          </UFormField>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <UFormField label="Parent Group">
              <USelect
                v-model="categoryForm.parentId"
                size="sm"
                :items="topLevelCategoryOptions"
                :disabled="editingCategoryHasChildren"
              />
            </UFormField>
            <UFormField label="Budget ($/month)">
              <UInput v-model.number="categoryForm.budgetAmount" size="sm" type="number" min="0" step="0.01" />
            </UFormField>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <UCheckbox v-model="categoryForm.isEssential" label="Essential category" />
            <UCheckbox
              v-model="categoryForm.isHousehold"
              label="Shared with household"
              :disabled="!canCreateSharedCategory"
            />
          </div>

          <p v-if="editingCategoryHasChildren" class="text-xs text-gray-500">
            This category has sub-categories and cannot become a sub-category itself.
          </p>
          <p v-if="!canCreateSharedCategory" class="text-xs text-gray-500">
            Shared categories can only be created by a household owner.
          </p>
          <p v-if="categoryFormError" class="text-sm text-red-500">{{ categoryFormError }}</p>

          <div class="flex justify-end gap-2 pt-2">
            <UButton type="button" size="sm" variant="outline" @click="showCategoryModal = false">Cancel</UButton>
            <UButton type="submit" size="sm" :loading="savingCategory">Save Category</UButton>
          </div>
        </form>
      </template>
    </UModal>

    <UModal v-model:open="showCategoryDeleteModal" title="Delete Category">
      <template #body>
        <p class="text-gray-700 dark:text-gray-300">
          Delete <strong>{{ deletingCategoryTarget?.name }}</strong>? This will remove the category from related transactions and rules.
        </p>
        <p v-if="categoryDeleteError" class="mt-2 text-sm text-red-500">{{ categoryDeleteError }}</p>
        <div class="mt-3 flex justify-end gap-2">
          <UButton size="sm" variant="outline" @click="showCategoryDeleteModal = false">Cancel</UButton>
          <UButton size="sm" color="error" :loading="deletingCategory" @click="deleteCategory">Delete</UButton>
        </div>
      </template>
    </UModal>

    <!-- Disconnect Confirmation Modal -->
    <UModal v-model:open="showDisconnectModal" title="Disconnect SimpleFIN">
      <template #body>
        <p class="text-gray-700 dark:text-gray-300">
          Disconnect SimpleFIN? Your existing transactions will stay, but future automatic sync will stop.
        </p>
        <p v-if="disconnectError" class="mt-2 text-red-500 text-sm">{{ disconnectError }}</p>
        <div class="mt-3 flex justify-end gap-2">
          <UButton size="sm" variant="outline" @click="showDisconnectModal = false">Cancel</UButton>
          <UButton size="sm" color="error" :loading="disconnecting" @click="disconnect">Disconnect</UButton>
        </div>
      </template>
    </UModal>

    <UModal v-model:open="showInviteModal" title="Invite Partner" class="bp-modal-form">
      <template #body>
        <div class="space-y-3">
          <UFormField label="Partner Email">
            <UInput v-model="inviteEmail" size="sm" type="email" placeholder="partner@example.com" />
          </UFormField>
          <p v-if="inviteError" class="text-red-500 text-sm">{{ inviteError }}</p>
          <div v-if="latestInviteLink" class="rounded-lg bg-gray-50 dark:bg-gray-800 px-3 py-2">
            <p class="text-xs text-gray-500 mb-1">Share this invite link:</p>
            <div class="flex gap-2">
              <UInput :model-value="latestInviteLink" readonly class="flex-1" />
              <UButton size="sm" variant="outline" @click="copyInviteLink(latestInviteLink)">Copy</UButton>
            </div>
          </div>
          <div class="flex justify-end gap-2">
            <UButton size="sm" variant="outline" @click="showInviteModal = false">Close</UButton>
            <UButton size="sm" :loading="inviting" @click="sendInvite">Send Invite</UButton>
          </div>
        </div>
      </template>
    </UModal>
    </div>
  </div>
</template>

<script setup lang="ts">
import { refDebounced, useStorage } from '@vueuse/core'
import {
  buildGroupedLeafCategoryItems,
  buildTopLevelCategoryItems,
  getCategoryHierarchy,
  type CategoryOptionItem,
} from '../utils/categories'

definePageMeta({ middleware: 'auth', title: 'Settings' })

const toast = useToast()
const { user } = useAuth()
const {
  household,
  members,
  splitDefaults,
  invitations,
  fetchHousehold,
  updateName,
  invitePartner,
  revokeInvitation,
  removeMember,
  leaveHousehold,
  updateSplitDefaults,
  isOwner,
} = useHousehold()

// ---- Accounts ----

interface Account {
  id: string
  name: string
  type: 'checking' | 'savings' | 'credit_card'
  balance: number
  creditLimit: number | null
  interestRate: number | null
  visibility: 'private' | 'shared' | 'balance_only'
  ownerName?: string | null
  isOwn?: boolean
  simplefinId?: string | null
}

const accounts = ref<Account[]>([])
type AccountType = Account['type']
type AccountVisibility = Account['visibility']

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

const accountRows = computed(() => accounts.value)

const showModal = ref(false)
const editingAccount = ref<Account | null>(null)
const submitting = ref(false)
const formError = ref('')

const defaultForm = () => ({
  name: '',
  type: 'checking' as AccountType,
  balance: 0,
  creditLimit: null as number | null,
  interestRate: null as number | null,
  visibility: 'private' as AccountVisibility,
})

const form = ref(defaultForm())

const showDeleteModal = ref(false)
const deletingAccount = ref<Account | null>(null)
const deleting = ref(false)
const deleteError = ref('')

// ---- Household ----

const householdNameDraft = ref('')
const savingHouseholdName = ref(false)
const showInviteModal = ref(false)
const inviteEmail = ref('')
const inviteError = ref('')
const inviting = ref(false)
const latestInviteLink = ref('')
const leavingHousehold = ref(false)
const savingSplitDefaults = ref(false)
type HouseholdPanelKey = 'identity' | 'accounts' | 'people' | 'split'
const householdPanels = useStorage<Record<HouseholdPanelKey, boolean>>('settings-household-panels', {
  identity: true,
  accounts: true,
  people: true,
  split: true,
})
const splitOverridesExpanded = useStorage('settings-split-overrides-expanded', true)

const splitTypeOptions = [
  { label: 'Equal', value: 'equal' },
  { label: 'Custom', value: 'custom' },
  { label: 'Mine', value: 'mine' },
  { label: 'Theirs', value: 'theirs' },
]

const splitGlobal = ref({
  splitType: 'equal' as 'equal' | 'custom' | 'mine' | 'theirs',
  customPercentage: 50,
})

const splitCategoryOverrides = ref<Array<{
  categoryId: string
  categoryName: string
  splitType: 'equal' | 'custom' | 'mine' | 'theirs'
  customPercentage: number
}>>([])
const splitOverrideSearch = ref('')
const splitOverridesCustomOnly = ref(false)
const debouncedSplitOverrideSearch = refDebounced(splitOverrideSearch, 120)
const normalizedSplitOverrideSearch = computed(() => debouncedSplitOverrideSearch.value.trim().toLowerCase())
const customSplitOverrideCount = computed(() =>
  splitCategoryOverrides.value.filter(override => override.splitType === 'custom').length,
)
const visibleSplitCategoryOverrides = computed(() =>
  splitCategoryOverrides.value.filter((override) => {
    if (splitOverridesCustomOnly.value && override.splitType !== 'custom') {
      return false
    }

    if (!normalizedSplitOverrideSearch.value) {
      return true
    }

    return override.categoryName.toLowerCase().includes(normalizedSplitOverrideSearch.value)
  }),
)

function isHouseholdPanelOpen(key: HouseholdPanelKey): boolean {
  return householdPanels.value[key] !== false
}

function toggleHouseholdPanel(key: HouseholdPanelKey) {
  householdPanels.value = {
    ...householdPanels.value,
    [key]: !isHouseholdPanelOpen(key),
  }
}

function formatDollars(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value)
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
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
    formError.value = 'Enter an account name.'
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
    formError.value = e?.data?.statusMessage ?? 'Could not save this account. Check the fields and try again.'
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
    deleteError.value = e?.data?.statusMessage ?? 'Could not delete this account. Try again.'
  } finally {
    deleting.value = false
  }
}

async function loadAccounts() {
  try {
    accounts.value = await $fetch<Account[]>('/api/accounts')
    syncSimplefinMappedAccountNames()
  } catch {
    accounts.value = []
    syncSimplefinMappedAccountNames()
  }
}

function syncHouseholdDrafts() {
  householdNameDraft.value = household.value?.name ?? ''

  const globalDefault = splitDefaults.value.find(defaultValue => defaultValue.categoryId === null)
  splitGlobal.value = {
    splitType: (globalDefault?.splitType ?? 'equal') as 'equal' | 'custom' | 'mine' | 'theirs',
    customPercentage: Math.round((globalDefault?.customPercentage ?? 0.5) * 100),
  }

  splitCategoryOverrides.value = assignableCategories.value.map((category) => {
    const override = splitDefaults.value.find(defaultValue => defaultValue.categoryId === category.id)
    return {
      categoryId: category.id,
      categoryName: category.name,
      splitType: (override?.splitType ?? 'equal') as 'equal' | 'custom' | 'mine' | 'theirs',
      customPercentage: Math.round((override?.customPercentage ?? 0.5) * 100),
    }
  })
}

async function saveHouseholdName() {
  if (!household.value || !householdNameDraft.value.trim()) return

  savingHouseholdName.value = true
  try {
    await updateName(householdNameDraft.value.trim())
    toast.add({ title: 'Household name saved.', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Could not update the household name.', color: 'error' })
  } finally {
    savingHouseholdName.value = false
  }
}

async function sendInvite() {
  if (!inviteEmail.value.trim()) {
    inviteError.value = 'Enter an email address to send the invite.'
    return
  }
  inviting.value = true
  inviteError.value = ''
  try {
    const invite = await invitePartner(inviteEmail.value.trim())
    latestInviteLink.value = invite.inviteUrl
    toast.add({ title: 'Invite created.', color: 'success' })
  } catch (error: any) {
    inviteError.value = error?.data?.statusMessage ?? 'Could not create this invite. Try again.'
  } finally {
    inviting.value = false
  }
}

async function revokeHouseholdInvitation(id: string) {
  try {
    await revokeInvitation(id)
    toast.add({ title: 'Invite revoked.', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Could not revoke this invite.', color: 'error' })
  }
}

async function removeMemberFromHousehold(memberId: string) {
  try {
    await removeMember(memberId)
    toast.add({ title: 'Member removed from household.', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Could not remove this member.', color: 'error' })
  }
}

async function leaveCurrentHousehold() {
  leavingHousehold.value = true
  try {
    await leaveHousehold()
    await loadAccounts()
    toast.add({ title: 'You left the household.', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Could not leave the household.', color: 'error' })
  } finally {
    leavingHousehold.value = false
  }
}

async function onAccountVisibilityChange(accountId: string, value: unknown) {
  const nextVisibility = typeof value === 'string'
    ? value
    : (value && typeof value === 'object' && 'value' in value ? String((value as any).value) : '')

  if (!nextVisibility) return

  try {
    const updated = await $fetch<Account>(`/api/accounts/${accountId}/visibility`, {
      method: 'PUT',
      body: { visibility: nextVisibility },
    })
    const idx = accounts.value.findIndex(account => account.id === updated.id)
    if (idx !== -1) {
      accounts.value[idx] = {
        ...accounts.value[idx],
        ...updated,
      }
    }
    toast.add({ title: 'Account visibility saved.', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Could not update account visibility.', color: 'error' })
  }
}

async function saveSplitDefaults() {
  savingSplitDefaults.value = true
  try {
    await updateSplitDefaults({
      globalDefault: {
        splitType: splitGlobal.value.splitType,
        customPercentage: splitGlobal.value.splitType === 'custom'
          ? Math.min(1, Math.max(0, splitGlobal.value.customPercentage / 100))
          : undefined,
      },
      categoryOverrides: splitCategoryOverrides.value.map((override) => ({
        categoryId: override.categoryId,
        splitType: override.splitType,
        customPercentage: override.splitType === 'custom'
          ? Math.min(1, Math.max(0, override.customPercentage / 100))
          : undefined,
      })),
    })
    syncHouseholdDrafts()
    toast.add({ title: 'Split settings saved.', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Could not save split settings.', color: 'error' })
  } finally {
    savingSplitDefaults.value = false
  }
}

async function copyInviteLink(path: string) {
  try {
    const inviteUrl = `${window.location.origin}${path}`
    await navigator.clipboard.writeText(inviteUrl)
    toast.add({ title: 'Invite link copied.', color: 'success' })
  } catch {
    toast.add({ title: 'Could not copy the invite link.', color: 'error' })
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
  errors: string[]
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
  mappedAccountName?: string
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
const simplefinAccountsCacheByUser = useStorage<Record<string, SimplefinAccount[]>>(
  'settings-simplefin-accounts-cache-v1',
  {},
)
const mappingSelections = ref<Record<string, string>>({})
const mappingInProgress = ref<Record<string, boolean>>({})

const setupToken = ref('')
const claiming = ref(false)
const claimError = ref('')

const syncing = ref(false)

const showDisconnectModal = ref(false)
const disconnecting = ref(false)
const disconnectError = ref('')

function currentSimplefinCacheKey(): string | null {
  return user.value?.id ?? null
}

function hydrateSimplefinAccountsFromCache() {
  const key = currentSimplefinCacheKey()
  if (!key || !syncStatus.value.connected) return
  if (!(key in simplefinAccountsCacheByUser.value)) return

  const cached = simplefinAccountsCacheByUser.value[key] ?? []
  simplefinAccounts.value = cached.map(withMappedAccountName)
  hasLoadedSimplefinAccounts.value = true
  simplefinAccountsError.value = ''
}

function persistSimplefinAccountsCache() {
  const key = currentSimplefinCacheKey()
  if (!key || !syncStatus.value.connected || !hasLoadedSimplefinAccounts.value) return

  simplefinAccountsCacheByUser.value = {
    ...simplefinAccountsCacheByUser.value,
    [key]: simplefinAccounts.value,
  }
}

function clearSimplefinAccountsCache() {
  const key = currentSimplefinCacheKey()
  if (!key || !(key in simplefinAccountsCacheByUser.value)) return

  const nextCache = { ...simplefinAccountsCacheByUser.value }
  delete nextCache[key]
  simplefinAccountsCacheByUser.value = nextCache
}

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
    if (syncStatus.value.connected && !hasLoadedSimplefinAccounts.value) {
      hydrateSimplefinAccountsFromCache()
    }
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
    const incoming = await $fetch<SimplefinAccount[]>('/api/sync/accounts')
    simplefinAccounts.value = incoming.map(withMappedAccountName)
    hasLoadedSimplefinAccounts.value = true
    persistSimplefinAccountsCache()
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    simplefinAccountsError.value = e?.data?.statusMessage ?? 'Could not load SimpleFIN accounts. Try again.'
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
    toast.add({ title: 'Connected to SimpleFIN.', color: 'success' })
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    claimError.value = e?.data?.statusMessage ?? 'Could not connect. Check your setup token and try again.'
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
      title: `Sync complete: ${result.synced} new transactions, ${result.updated} updated.`,
      color: 'success',
    })
    for (const err of result.errors ?? []) {
      toast.add({ title: err, color: 'warning', duration: 8000 })
    }
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Sync failed. Please try again.', color: 'error' })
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
    clearSimplefinAccountsCache()
    await loadSyncStatus()
    toast.add({ title: 'Disconnected from SimpleFIN.', color: 'neutral' })
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    disconnectError.value = e?.data?.statusMessage ?? 'Could not disconnect from SimpleFIN. Try again.'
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
  syncSimplefinMappedAccountNames()
}

function markSimplefinAccountMapped(simplefinAccountId: string, mappedAccountId: string, mappedAccountName?: string) {
  simplefinAccounts.value = simplefinAccounts.value.map((account) => {
    if (account.id !== simplefinAccountId) return account
    return {
      ...account,
      mapped: true,
      mappedAccountId,
      mappedAccountName: mappedAccountName ?? accountNameById(mappedAccountId),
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
      mappedAccountName: undefined,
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
      mappedAccountName: undefined,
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

function mappedInternalAccountName(sfAccount: SimplefinAccount): string {
  if (!sfAccount.mappedAccountId) return '—'
  return sfAccount.mappedAccountName ?? accountNameById(sfAccount.mappedAccountId)
}

function withMappedAccountName(sfAccount: SimplefinAccount): SimplefinAccount {
  if (!sfAccount.mapped || !sfAccount.mappedAccountId) {
    return {
      ...sfAccount,
      mappedAccountName: undefined,
    }
  }
  return {
    ...sfAccount,
    mappedAccountName: accountNameById(sfAccount.mappedAccountId),
  }
}

function syncSimplefinMappedAccountNames() {
  if (simplefinAccounts.value.length === 0) return
  simplefinAccounts.value = simplefinAccounts.value.map(withMappedAccountName)
}

const mappedSimplefinAccounts = computed(() =>
  simplefinAccounts.value.filter(account => account.mapped && Boolean(account.mappedAccountId)),
)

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
    markSimplefinAccountMapped(simplefinAccountId, result.id, result.name)
    mappingSelections.value[simplefinAccountId] = ''

    if (result.syncTriggered && result.syncError) {
      toast.add({ title: `Mapped, but sync failed: ${result.syncError}`, color: 'warning' })
    } else if (result.syncTriggered) {
      toast.add({ title: 'Account mapped and synced.', color: 'success' })
    } else {
      toast.add({ title: 'Account mapped. Run Sync Now after you finish mapping.', color: 'success' })
    }
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Could not map this account.', color: 'error' })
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
    markSimplefinAccountMapped(simplefinAccountId, result.id, result.name)
    mappingSelections.value[simplefinAccountId] = ''

    if (result.syncTriggered && result.syncError) {
      toast.add({ title: `Mapped, but sync failed: ${result.syncError}`, color: 'warning' })
    } else if (result.syncTriggered) {
      toast.add({ title: 'Account created, mapped, and synced.', color: 'success' })
    } else {
      toast.add({ title: 'Account created and mapped. Run Sync Now after you finish mapping.', color: 'success' })
    }
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    toast.add({ title: e?.data?.statusMessage ?? 'Could not create and map this account.', color: 'error' })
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
    toast.add({ title: e?.data?.statusMessage ?? 'Could not unmap this account.', color: 'error' })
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

interface Category extends CategoryOptionItem {
  parentId: string | null
  icon: string | null
  color: string | null
  budgetAmount: number
  isEssential: boolean
  isHousehold: boolean
  isAssignable?: boolean
  hasChildren?: boolean
}

type CategoryDisplayRow =
  | {
    kind: 'section'
    key: string
    label: string
  }
  | {
    kind: 'parent'
    key: string
    category: Category
    totalChildren: number
  }
  | {
    kind: 'child'
    key: string
    category: Category
    groupName: string
  }
  | {
    kind: 'leaf'
    key: string
    category: Category
  }

const categorizationRules = ref<CategorizationRule[]>([])
const categories = ref<Category[]>([])
const addingRule = ref(false)
const ruleError = ref('')
const newRule = ref({ pattern: '', categoryId: '' })
const showCategoryModal = ref(false)
const showCategoryDeleteModal = ref(false)
const savingCategory = ref(false)
const deletingCategory = ref(false)
const categoryFormError = ref('')
const categoryDeleteError = ref('')
const editingCategoryId = ref<string | null>(null)
const deletingCategoryTarget = ref<Category | null>(null)
const categorySearch = ref('')
const leafOnlyView = ref(false)
const NO_PARENT_GROUP_VALUE = '__no_parent_group__'
const categoryForm = ref({
  name: '',
  parentId: NO_PARENT_GROUP_VALUE,
  budgetAmount: 0,
  isEssential: false,
  isHousehold: false,
})

const rulesColumns = [
  { accessorKey: 'pattern', header: 'Pattern' },
  { accessorKey: 'categoryName', header: 'Category' },
  { id: 'actions', header: '' },
]

const categoryParentIdSet = computed(() =>
  new Set(
    categories.value
      .map(category => category.parentId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  ),
)

const assignableCategories = computed(() =>
  categories.value
    .filter(category => {
      if (typeof category.isAssignable === 'boolean') {
        return category.isAssignable
      }
      return !categoryParentIdSet.value.has(category.id)
    }),
)

const categoryHierarchy = computed(() => getCategoryHierarchy(categories.value))
const categoryGroups = computed(() =>
  categoryHierarchy.value.groups.map(group => ({
    parent: group.parent as Category,
    children: group.children as Category[],
  })),
)
const ungroupedCategories = computed(() => categoryHierarchy.value.ungroupedLeaf as Category[])
const debouncedCategorySearch = refDebounced(categorySearch, 120)
const normalizedCategorySearch = computed(() => debouncedCategorySearch.value.trim().toLowerCase())

function isCategoryAssignable(category: Category): boolean {
  if (typeof category.isAssignable === 'boolean') {
    return category.isAssignable
  }
  return !categoryParentIdSet.value.has(category.id)
}

function withAssignable(category: Category): Category {
  if (typeof category.isAssignable === 'boolean') {
    return category
  }
  return {
    ...category,
    isAssignable: isCategoryAssignable(category),
  }
}

function categoryMatchesQuery(category: Category, groupName?: string): boolean {
  if (!normalizedCategorySearch.value) return true
  const query = normalizedCategorySearch.value
  return category.name.toLowerCase().includes(query)
    || (groupName?.toLowerCase().includes(query) ?? false)
}

const categoryDisplayRows = computed<CategoryDisplayRow[]>(() => {
  const rows: CategoryDisplayRow[] = []
  const hasQuery = normalizedCategorySearch.value.length > 0

  for (const group of categoryGroups.value) {
    const parent = group.parent
    const children = group.children
    const parentMatches = categoryMatchesQuery(parent)
    const visibleChildren = children.filter((child) => {
      if (!hasQuery) return true
      return parentMatches || categoryMatchesQuery(child, parent.name)
    })

    if (!leafOnlyView.value && (parentMatches || visibleChildren.length > 0 || !hasQuery)) {
      rows.push({
        kind: 'parent',
        key: `parent-${parent.id}`,
        category: withAssignable(parent),
        totalChildren: children.length,
      })
    }

    for (const child of visibleChildren) {
      rows.push({
        kind: 'child',
        key: `child-${child.id}`,
        category: withAssignable(child),
        groupName: parent.name,
      })
    }
  }

  const visibleUngrouped = ungroupedCategories.value.filter(category => categoryMatchesQuery(category))
  if (visibleUngrouped.length > 0) {
    rows.push({
      kind: 'section',
      key: 'section-ungrouped',
      label: 'Ungrouped',
    })

    for (const category of visibleUngrouped) {
      rows.push({
        kind: 'leaf',
        key: `leaf-${category.id}`,
        category: withAssignable(category),
      })
    }
  }

  return rows
})

const visibleCategoryCount = computed(() =>
  categoryDisplayRows.value.filter(row => row.kind !== 'section').length,
)

const categorySelectOptions = computed(() =>
  buildGroupedLeafCategoryItems(categories.value),
)

const topLevelCategoryOptions = computed(() =>
  buildTopLevelCategoryItems(
    categories.value.filter(category => category.id !== editingCategoryId.value),
    {
      emptyOption: { label: 'No parent group', value: NO_PARENT_GROUP_VALUE },
    },
  ),
)

const canCreateSharedCategory = computed(() => Boolean(household.value?.id) && isOwner.value)

const editingCategory = computed(() =>
  editingCategoryId.value
    ? categories.value.find(category => category.id === editingCategoryId.value) ?? null
    : null,
)

const editingCategoryHasChildren = computed(() => {
  if (!editingCategory.value) return false
  if (typeof editingCategory.value.hasChildren === 'boolean') {
    return editingCategory.value.hasChildren
  }
  return categoryParentIdSet.value.has(editingCategory.value.id)
})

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

function openCategoryEditor(category?: Category) {
  editingCategoryId.value = category?.id ?? null
  categoryFormError.value = ''

  categoryForm.value = {
    name: category?.name ?? '',
    parentId: category?.parentId ?? NO_PARENT_GROUP_VALUE,
    budgetAmount: category ? category.budgetAmount / 100 : 0,
    isEssential: category?.isEssential ?? false,
    isHousehold: category?.isHousehold ?? false,
  }

  showCategoryModal.value = true
}

function openCategoryDelete(category: Category) {
  deletingCategoryTarget.value = category
  categoryDeleteError.value = ''
  showCategoryDeleteModal.value = true
}

async function saveCategory() {
  if (!categoryForm.value.name.trim()) {
    categoryFormError.value = 'Enter a category name.'
    return
  }

  const makingShared =
    categoryForm.value.isHousehold
    && (!editingCategory.value || !editingCategory.value.isHousehold)

  if (!canCreateSharedCategory.value && makingShared) {
    categoryFormError.value = 'Only the household owner can create shared categories.'
    return
  }

  savingCategory.value = true
  categoryFormError.value = ''

  const payload: Record<string, unknown> = {
    name: categoryForm.value.name.trim(),
    parentId:
      !categoryForm.value.parentId || categoryForm.value.parentId === NO_PARENT_GROUP_VALUE
        ? null
        : categoryForm.value.parentId,
    budgetAmount: Math.round((categoryForm.value.budgetAmount || 0) * 100),
    isEssential: categoryForm.value.isEssential,
  }

  if (!editingCategory.value || editingCategory.value.isHousehold !== categoryForm.value.isHousehold) {
    payload.isHousehold = categoryForm.value.isHousehold
  }

  try {
    if (editingCategoryId.value) {
      await $fetch(`/api/categories/${editingCategoryId.value}`, {
        method: 'PUT',
        body: payload,
      })
    } else {
      await $fetch('/api/categories', {
        method: 'POST',
        body: payload,
      })
    }

    showCategoryModal.value = false
    await Promise.all([loadCategories(), loadCategorizationRules()])
    syncHouseholdDrafts()
    toast.add({ title: editingCategoryId.value ? 'Category updated.' : 'Category created.', color: 'success' })
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    categoryFormError.value = e?.data?.statusMessage ?? 'Could not save this category. Try again.'
  } finally {
    savingCategory.value = false
  }
}

async function deleteCategory() {
  if (!deletingCategoryTarget.value) return

  deletingCategory.value = true
  categoryDeleteError.value = ''
  try {
    await $fetch(`/api/categories/${deletingCategoryTarget.value.id}`, { method: 'DELETE' })
    showCategoryDeleteModal.value = false
    await Promise.all([loadCategories(), loadCategorizationRules()])
    syncHouseholdDrafts()
    toast.add({ title: 'Category deleted.', color: 'success' })
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    categoryDeleteError.value = e?.data?.statusMessage ?? 'Could not delete this category. Try again.'
  } finally {
    deletingCategory.value = false
  }
}

async function addRule() {
  if (!newRule.value.pattern.trim() || !newRule.value.categoryId) {
    ruleError.value = 'Enter a pattern and choose a category.'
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
    ruleError.value = e?.data?.statusMessage ?? 'Could not save this rule. Try again.'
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
    toast.add({ title: e?.data?.statusMessage ?? 'Could not delete this rule.', color: 'error' })
  }
}

onMounted(async () => {
  await Promise.all([
    loadAccounts(),
    loadSyncStatus(),
    loadCategories(),
    loadCategorizationRules(),
    fetchHousehold(),
  ])
  if (syncStatus.value.connected && !hasLoadedSimplefinAccounts.value) {
    hydrateSimplefinAccountsFromCache()
  }
  syncHouseholdDrafts()
})

watch(
  () => [household.value?.id, categories.value.length, splitDefaults.value.length],
  () => {
    syncHouseholdDrafts()
  },
)

watch(showInviteModal, (open) => {
  if (open) return
  inviteEmail.value = ''
  inviteError.value = ''
  latestInviteLink.value = ''
})

watch(
  simplefinAccounts,
  () => {
    persistSimplefinAccountsCache()
  },
  { deep: true },
)

watch(
  () => user.value?.id,
  () => {
    if (syncStatus.value.connected && !hasLoadedSimplefinAccounts.value) {
      hydrateSimplefinAccountsFromCache()
    }
  },
)
</script>

<style scoped>
.settings-page {
  width: min(116rem, 100%);
  margin-inline: auto;
  padding: clamp(0.64rem, 1.2vw, 1rem);
  display: grid;
  gap: clamp(0.66rem, 1vw, 0.95rem);
}

.settings-hero {
  display: grid;
  gap: 0.6rem;
  padding: clamp(0.68rem, 1vw, 0.9rem);
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 18%, transparent);
  border-radius: 1rem;
  background:
    radial-gradient(circle at 95% 10%, color-mix(in oklch, var(--color-primary-500) 18%, transparent) 0%, transparent 44%),
    linear-gradient(145deg, color-mix(in oklch, var(--color-gray-950) 86%, black), color-mix(in oklch, var(--color-gray-900) 84%, var(--color-primary-500) 8%));
  box-shadow: 0 20px 44px -34px color-mix(in oklch, var(--color-gray-950) 94%, black);
}

.settings-hero__content {
  display: grid;
  gap: 0.45rem;
}

.settings-kicker {
  margin: 0;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: color-mix(in oklch, var(--color-primary-400) 72%, var(--color-gray-300));
}

.settings-title {
  margin: 0;
  font-size: clamp(1.55rem, 2.2vw, 2.2rem);
  line-height: 1.1;
  color: color-mix(in oklch, white 92%, var(--color-primary-200));
}

.settings-subtitle {
  margin: 0;
  max-width: 62ch;
  color: color-mix(in oklch, var(--color-gray-300) 88%, var(--color-primary-200));
}

.settings-metrics {
  margin: 0;
  display: grid;
  gap: 0.5rem;
  grid-template-columns: repeat(auto-fit, minmax(8.8rem, 1fr));
}

.settings-metric {
  padding: 0.48rem 0.58rem;
  border-radius: 0.8rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 16%, transparent);
  background: color-mix(in oklch, var(--color-gray-950) 72%, var(--color-primary-500) 9%);
}

.settings-metric dt {
  margin: 0;
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: color-mix(in oklch, var(--color-gray-400) 92%, var(--color-primary-300));
}

.settings-metric dd {
  margin: 0.2rem 0 0;
  font-size: 1rem;
  font-weight: 700;
  color: color-mix(in oklch, var(--color-gray-50) 94%, var(--color-primary-100));
}

.settings-nav {
  position: sticky;
  top: 0.75rem;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.38rem;
  border-radius: 0.85rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 20%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 88%, black);
  backdrop-filter: blur(6px);
}

.settings-nav a {
  border-radius: 999px;
  padding: 0.3rem 0.56rem;
  font-size: 0.74rem;
  font-weight: 600;
  color: color-mix(in oklch, var(--color-gray-300) 85%, var(--color-primary-200));
  text-decoration: none;
  transition: background-color 160ms ease, color 160ms ease;
}

.settings-nav a:hover {
  background: color-mix(in oklch, var(--color-primary-400) 24%, transparent);
  color: color-mix(in oklch, var(--color-gray-100) 88%, var(--color-primary-100));
}

.settings-sections {
  display: grid;
  gap: clamp(0.68rem, 0.95vw, 0.9rem);
}

.settings-section {
  padding: clamp(0.68rem, 0.95vw, 0.86rem);
  border-radius: 1rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 15%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 80%, black);
  display: grid;
  gap: 0.54rem;
  scroll-margin-top: 4.8rem;
  transition: border-color 160ms ease, background-color 160ms ease;
}

.settings-section:hover {
  border-color: color-mix(in oklch, var(--color-primary-400) 26%, var(--color-gray-300));
  background: color-mix(in oklch, var(--color-gray-900) 76%, black);
}

.section-header {
  display: flex;
  justify-content: space-between;
  gap: 0.7rem;
  align-items: flex-start;
  flex-wrap: wrap;
}

.section-kicker {
  margin: 0;
  font-size: 0.68rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: color-mix(in oklch, var(--color-gray-400) 88%, var(--color-primary-300));
}

.section-title {
  margin: 0.18rem 0 0;
  font-size: clamp(1rem, 1.1vw, 1.14rem);
  line-height: 1.25;
}

.section-copy {
  margin: 0.24rem 0 0;
  max-width: 60ch;
  color: color-mix(in oklch, var(--color-gray-400) 92%, var(--color-primary-200));
  font-size: 0.82rem;
}

.settings-card {
  border-radius: 0.95rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 72%, black);
}

.settings-card :deep([data-slot='header']) {
  padding: 0.62rem 0.72rem;
}

.settings-card :deep([data-slot='body']) {
  padding: 0.66rem 0.72rem;
}

.settings-card :deep([data-slot='footer']) {
  padding: 0.56rem 0.72rem;
}

.sync-workspace-card {
  position: relative;
  overflow: hidden;
}

.sync-workspace-card::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: color-mix(in oklch, var(--color-primary-500) 76%, var(--color-warning-400));
}

.sync-connect,
.sync-workflow {
  display: grid;
  gap: 0.75rem;
}

.sync-status-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
}

.sync-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.sync-mapping-shell {
  display: grid;
  gap: 0.65rem;
  margin-top: 0.25rem;
  padding-top: 0.75rem;
  border-top: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
}

.sync-mapping-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.sync-mapping-title {
  margin: 0;
  font-size: 0.75rem;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: color-mix(in oklch, var(--color-gray-300) 90%, var(--color-primary-200));
}

.sync-mapping-copy {
  margin: 0.18rem 0 0;
  max-width: 64ch;
  font-size: 0.8rem;
  color: color-mix(in oklch, var(--color-gray-400) 90%, var(--color-primary-200));
}

.sync-mapping-state {
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  border-radius: 0.78rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 12%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 58%, black);
  color: color-mix(in oklch, var(--color-gray-400) 90%, var(--color-primary-200));
  padding: 0.72rem;
  font-size: 0.82rem;
  text-align: center;
}

.sync-mapping-state--idle {
  display: grid;
  gap: 0.55rem;
}

.sync-mapping-state--error {
  color: color-mix(in oklch, var(--color-error-300) 88%, var(--color-error-500));
}

.sync-mapping-list {
  display: grid;
  gap: 0.5rem;
}

.sync-mapping-summary {
  display: grid;
  gap: 0.42rem;
  padding: 0.58rem 0.64rem;
  border-radius: 0.74rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 12%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 52%, var(--color-primary-500) 9%);
}

.sync-mapping-summary__title {
  margin: 0;
  font-size: 0.68rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: color-mix(in oklch, var(--color-gray-400) 90%, var(--color-primary-200));
}

.sync-mapping-summary__list {
  display: grid;
  gap: 0.28rem;
}

.sync-mapping-summary__item {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  flex-wrap: wrap;
  font-size: 0.79rem;
  color: color-mix(in oklch, var(--color-gray-200) 88%, var(--color-primary-100));
}

.sync-mapping-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.65rem;
  align-items: center;
  padding: 0.62rem 0.7rem;
  border-radius: 0.82rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 12%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 54%, black);
}

.sync-mapping-row__meta {
  min-width: 0;
}

.sync-mapping-row__name {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 650;
  color: color-mix(in oklch, var(--color-gray-100) 92%, var(--color-primary-100));
}

.sync-mapping-row__institution {
  margin: 0.14rem 0 0;
  font-size: 0.75rem;
  color: color-mix(in oklch, var(--color-gray-400) 92%, var(--color-primary-200));
}

.sync-mapping-row__balance {
  margin-top: 0.28rem;
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  font-size: 0.82rem;
}

.sync-mapping-row__controls,
.sync-mapping-row__mapped {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.sync-mapping-row__mapped-label {
  font-size: 0.82rem;
  color: color-mix(in oklch, var(--color-gray-400) 90%, var(--color-primary-200));
}

.sync-mapping-select {
  min-width: 10rem;
}

.household-layout {
  display: grid;
  gap: 0.75rem;
}

.household-block {
  position: relative;
  overflow: hidden;
  display: grid;
  gap: 0.6rem;
  border-radius: 0.82rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 16%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 66%, black);
  padding: 0.72rem;
}

.household-block::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: color-mix(in oklch, var(--color-primary-500) 76%, var(--color-gray-400));
}

.household-block--split {
  gap: 0.7rem;
}

.household-block--identity::before {
  background: color-mix(in oklch, var(--color-warning-400) 86%, var(--color-primary-400));
}

.household-block--accounts::before {
  background: color-mix(in oklch, var(--color-primary-400) 84%, var(--color-gray-300));
}

.household-block--people::before {
  background: color-mix(in oklch, var(--color-success-400) 80%, var(--color-primary-300));
}

.household-block--split::before {
  background: color-mix(in oklch, var(--color-warning-500) 80%, var(--color-primary-400));
}

.household-block__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}

.household-header-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.household-heading {
  margin: 0;
  font-size: 0.74rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: color-mix(in oklch, var(--color-gray-200) 86%, var(--color-primary-200));
}

.household-role {
  margin: 0;
  font-size: 0.74rem;
  color: color-mix(in oklch, var(--color-gray-400) 90%, var(--color-primary-200));
}

.household-muted {
  margin: 0;
  font-size: 0.72rem;
  color: color-mix(in oklch, var(--color-gray-500) 90%, var(--color-primary-200));
}

.household-panel {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 220ms ease;
}

.household-panel.is-open {
  grid-template-rows: 1fr;
}

.household-panel__inner {
  min-height: 0;
  overflow: hidden;
  display: grid;
  gap: 0.55rem;
}

.household-name-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
  align-items: end;
}

.household-name-field {
  margin: 0;
}

.household-save-btn {
  min-width: 5rem;
  align-self: end;
}

.household-subgrid {
  display: grid;
  gap: 0.6rem;
}

.household-subpanel {
  display: grid;
  gap: 0.45rem;
  border-radius: 0.7rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 58%, black);
  padding: 0.55rem;
}

.household-subheading {
  margin: 0;
  font-size: 0.68rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: color-mix(in oklch, var(--color-gray-400) 92%, var(--color-primary-300));
}

.household-list {
  display: grid;
  gap: 0.4rem;
}

.household-list-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
  align-items: center;
  padding: 0.5rem 0.55rem;
  border-radius: 0.62rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 12%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 46%, black);
}

.household-list-name {
  margin: 0;
  font-size: 0.83rem;
  font-weight: 600;
  line-height: 1.2;
}

.household-list-meta {
  margin: 0.08rem 0 0;
  font-size: 0.72rem;
  color: color-mix(in oklch, var(--color-gray-400) 90%, var(--color-primary-200));
}

.household-empty-state {
  padding: 0.62rem;
  border-radius: 0.62rem;
  border: 1px dashed color-mix(in oklch, var(--color-gray-300) 16%, transparent);
  color: color-mix(in oklch, var(--color-gray-500) 90%, var(--color-primary-200));
  text-align: center;
  font-size: 0.8rem;
}

.household-account-list {
  display: grid;
  gap: 0.45rem;
}

.household-account-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.6rem;
  align-items: center;
  padding: 0.5rem 0.55rem;
  border-radius: 0.64rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 12%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 48%, black);
}

.household-account-name {
  margin: 0;
  font-size: 0.83rem;
  font-weight: 600;
  line-height: 1.2;
}

.household-account-meta {
  margin: 0.08rem 0 0;
  font-size: 0.72rem;
  color: color-mix(in oklch, var(--color-gray-400) 88%, var(--color-primary-200));
  text-transform: capitalize;
}

.categories-ledger {
  display: grid;
  gap: 0.75rem;
}

.categories-toolbar {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.categories-toolbar__search {
  min-width: 14rem;
  flex: 1 1 17rem;
}

.categories-table-shell {
  overflow: auto;
  border-radius: 0.9rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 90%, black);
}

.categories-table {
  width: 100%;
  min-width: 58rem;
  border-collapse: collapse;
  font-size: 0.8rem;
}

.categories-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 0.6rem 0.65rem;
  text-align: left;
  font-size: 0.66rem;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: color-mix(in oklch, var(--color-gray-400) 94%, var(--color-primary-200));
  background: color-mix(in oklch, var(--color-gray-900) 94%, black);
  border-bottom: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
}

.categories-table__actions-head {
  text-align: right;
}

.categories-row td {
  padding: 0.45rem 0.65rem;
  border-bottom: 1px solid color-mix(in oklch, var(--color-gray-300) 10%, transparent);
}

.categories-row:nth-child(even):not(.categories-row--section) {
  background: color-mix(in oklch, var(--color-gray-900) 68%, transparent);
}

.categories-row--parent td {
  background: color-mix(in oklch, var(--color-gray-900) 50%, var(--color-primary-500) 8%);
}

.categories-row--leaf td,
.categories-row--child td {
  background: color-mix(in oklch, var(--color-gray-900) 40%, transparent);
}

.categories-section-row {
  padding: 0.4rem 0.65rem !important;
  font-size: 0.63rem;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: color-mix(in oklch, var(--color-gray-500) 90%, var(--color-primary-300));
  background: color-mix(in oklch, var(--color-gray-950) 90%, black);
}

.categories-name-wrap {
  min-width: 0;
}

.categories-name {
  margin: 0;
  line-height: 1.2;
  font-weight: 550;
  color: color-mix(in oklch, var(--color-gray-50) 94%, var(--color-primary-100));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.categories-name--group {
  text-transform: uppercase;
  letter-spacing: 0.06em;
  font-size: 0.7rem;
  color: color-mix(in oklch, var(--color-gray-200) 86%, var(--color-primary-200));
}

.categories-name--child {
  padding-left: 0.95rem;
  position: relative;
}

.categories-name--child::before {
  content: '';
  position: absolute;
  left: 0.2rem;
  top: 0.5rem;
  width: 0.45rem;
  height: 1px;
  background: color-mix(in oklch, var(--color-gray-400) 75%, transparent);
}

.categories-meta {
  margin: 0.1rem 0 0;
  font-size: 0.68rem;
  color: color-mix(in oklch, var(--color-gray-400) 92%, var(--color-primary-200));
}

.categories-cell-muted {
  font-size: 0.72rem;
  color: color-mix(in oklch, var(--color-gray-400) 88%, var(--color-primary-200));
}

.categories-cell-value {
  font-variant-numeric: tabular-nums;
  color: color-mix(in oklch, var(--color-gray-200) 92%, var(--color-primary-100));
}

.categories-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.65rem;
  padding: 0.16rem 0.38rem;
  border-radius: 999px;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 16%, transparent);
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.categories-pill.is-on {
  color: color-mix(in oklch, var(--color-gray-100) 94%, var(--color-primary-100));
  border-color: color-mix(in oklch, var(--color-primary-400) 36%, var(--color-gray-300));
  background: color-mix(in oklch, var(--color-primary-500) 20%, transparent);
}

.categories-pill.is-off {
  color: color-mix(in oklch, var(--color-gray-500) 92%, var(--color-primary-300));
}

.categories-actions-cell {
  text-align: right;
}

.categories-actions {
  display: inline-flex;
  justify-content: flex-end;
  gap: 0.35rem;
}

.categories-empty-state {
  padding: 1rem 0.65rem;
  text-align: center;
  color: color-mix(in oklch, var(--color-gray-400) 90%, var(--color-primary-200));
}

.settings-table-shell {
  overflow-x: auto;
  border-radius: 0.95rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 72%, black);
}

.settings-table-shell :deep(table) {
  min-width: 46rem;
}

.settings-page :deep(.text-gray-500) {
  color: color-mix(in oklch, var(--color-gray-400) 88%, var(--color-primary-200));
}

.settings-page :deep(h3.font-medium) {
  font-size: 0.82rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: color-mix(in oklch, var(--color-gray-400) 90%, var(--color-primary-300));
}

.settings-page :deep(thead th) {
  padding-block: 0.62rem;
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: color-mix(in oklch, var(--color-gray-400) 92%, var(--color-primary-200));
}

.settings-page :deep(tbody td) {
  padding-block: 0.56rem;
  vertical-align: middle;
}

.settings-page :deep(button:not(:disabled)) {
  cursor: pointer;
}

.settings-page :deep(button:disabled) {
  cursor: not-allowed;
}

.settings-page :deep(.rounded-lg.border.border-gray-200),
.settings-page :deep(.rounded-lg.border.border-gray-200.dark\:border-gray-700) {
  border-color: color-mix(in oklch, var(--color-gray-300) 14%, transparent);
}

.split-defaults {
  display: grid;
  gap: 0.6rem;
}

.split-defaults__header {
  display: grid;
  gap: 0.3rem;
}

.split-panel {
  display: grid;
  gap: 0.66rem;
  padding: 0.62rem;
  border-radius: 0.85rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 16%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 68%, black);
}

.split-overrides {
  display: grid;
  gap: 0.45rem;
}

.split-overrides__controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  align-items: center;
}

.split-overrides__search {
  min-width: 14rem;
  flex: 1 1 16rem;
}

.split-overrides__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.split-overrides__header-right {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.split-overrides__header h4 {
  margin: 0;
  font-size: 0.72rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: color-mix(in oklch, var(--color-gray-400) 92%, var(--color-primary-300));
}

.split-overrides__header span {
  font-size: 0.75rem;
  font-weight: 700;
  color: color-mix(in oklch, var(--color-gray-300) 86%, var(--color-primary-200));
}

.split-overrides__list {
  max-height: 18rem;
  overflow-y: auto;
  display: grid;
  gap: 0.4rem;
  padding-right: 0.25rem;
}

.split-overrides__panel {
  border-radius: 0.7rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 12%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 56%, black);
  padding: 0.55rem;
}

.split-overrides__empty {
  padding: 0.72rem;
  text-align: center;
  border-radius: 0.64rem;
  border: 1px dashed color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  color: color-mix(in oklch, var(--color-gray-500) 90%, var(--color-primary-200));
  font-size: 0.76rem;
}

.split-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.7rem;
  align-items: center;
  padding: 0.52rem 0.58rem;
  border-radius: 0.7rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 12%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 56%, black);
}

.split-row--global {
  border-color: color-mix(in oklch, var(--color-primary-400) 30%, var(--color-gray-300));
  background: color-mix(in oklch, var(--color-gray-900) 50%, var(--color-primary-500) 8%);
}

.split-row__label {
  display: grid;
  gap: 0.15rem;
}

.split-name {
  margin: 0;
  font-size: 0.86rem;
  font-weight: 600;
  line-height: 1.2;
}

.split-note {
  margin: 0;
  font-size: 0.74rem;
  color: color-mix(in oklch, var(--color-gray-400) 92%, var(--color-primary-200));
}

.split-row__controls {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.split-select {
  width: 10rem;
}

.split-percent {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.76rem;
  color: color-mix(in oklch, var(--color-gray-400) 92%, var(--color-primary-200));
}

.split-percent__input {
  width: 4.6rem;
}

@media (min-width: 900px) {
  .settings-hero {
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
    align-items: end;
  }
}

@media (min-width: 980px) {
  .household-layout {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .household-block--people,
  .household-block--split,
  .household-block--leave {
    grid-column: 1 / -1;
  }

  .household-subgrid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .settings-page {
    padding-inline: 0.6rem;
  }

  .settings-section {
    padding: 0.72rem;
  }

  .settings-nav {
    top: 0.4rem;
  }

  .section-copy {
    font-size: 0.84rem;
  }

  .sync-mapping-row {
    grid-template-columns: 1fr;
    align-items: stretch;
  }

  .sync-mapping-row__controls,
  .sync-mapping-row__mapped {
    justify-content: flex-start;
  }

  .sync-mapping-select {
    min-width: 100%;
  }

  .split-row {
    grid-template-columns: 1fr;
    gap: 0.45rem;
  }

  .split-row__controls {
    justify-content: flex-start;
  }

  .split-select {
    width: 100%;
    max-width: 15rem;
  }

  .household-name-row,
  .household-list-row,
  .household-account-row {
    grid-template-columns: 1fr;
  }

  .household-header-actions {
    width: 100%;
    justify-content: space-between;
  }

  .household-save-btn {
    width: 100%;
  }

  .split-overrides__controls {
    align-items: flex-start;
  }

  .split-overrides__search {
    min-width: 100%;
  }

  .categories-toolbar {
    align-items: flex-start;
  }

  .categories-toolbar__search {
    min-width: 100%;
  }

  .categories-table {
    min-width: 50rem;
  }
}
</style>
