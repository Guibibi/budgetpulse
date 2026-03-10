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
    </section>

    <!-- Household Section -->
    <section>
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-semibold">Household</h2>
        <UBadge v-if="household" variant="soft" :color="isOwner ? 'primary' : 'neutral'">
          {{ isOwner ? 'Owner' : 'Partner' }}
        </UBadge>
      </div>

      <UCard class="space-y-6">
        <template v-if="household">
          <div class="space-y-3">
            <UFormField label="Household Name">
              <div class="flex gap-2">
                <UInput
                  v-model="householdNameDraft"
                  class="flex-1"
                  :disabled="!isOwner"
                />
                <UButton
                  :disabled="!isOwner || householdNameDraft.trim() === household.name"
                  :loading="savingHouseholdName"
                  @click="saveHouseholdName"
                >
                  Save
                </UButton>
              </div>
            </UFormField>
            <p class="text-xs text-gray-500">
              Your role: <strong class="capitalize">{{ user?.role }}</strong>
            </p>
          </div>

          <div class="space-y-2">
            <h3 class="font-medium">Members</h3>
            <div class="space-y-2">
              <div
                v-for="member in members"
                :key="member.id"
                class="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2"
              >
                <div class="min-w-0">
                  <p class="text-sm font-medium text-gray-900 dark:text-white truncate">
                    {{ member.name }} <span v-if="member.id === user?.id" class="text-xs text-gray-500">(you)</span>
                  </p>
                  <p class="text-xs text-gray-500">{{ member.email }}</p>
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

          <div v-if="isOwner" class="space-y-3">
            <div class="flex justify-between items-center">
              <h3 class="font-medium">Pending Invitations</h3>
              <UButton size="sm" icon="i-heroicons-plus" @click="showInviteModal = true">
                Invite Partner
              </UButton>
            </div>

            <div
              v-if="invitations.length === 0"
              class="text-sm text-gray-500 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 px-3 py-4 text-center"
            >
              No pending invitations.
            </div>
            <div v-else class="space-y-2">
              <div
                v-for="invitation in invitations"
                :key="invitation.id"
                class="rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2"
              >
                <div class="flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <p class="text-sm font-medium truncate">{{ invitation.email }}</p>
                    <p class="text-xs text-gray-500">Expires {{ formatDateTime(invitation.expiresAt) }}</p>
                  </div>
                  <div class="flex gap-2">
                    <UButton size="xs" variant="outline" @click="copyInviteLink(invitation.inviteUrl)">Copy Link</UButton>
                    <UButton size="xs" color="error" variant="outline" @click="revokeHouseholdInvitation(invitation.id)">Revoke</UButton>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="space-y-2">
            <h3 class="font-medium">Account Visibility</h3>
            <div class="space-y-2">
              <div
                v-for="account in accounts"
                :key="account.id"
                class="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2 gap-2"
              >
                <div class="min-w-0">
                  <p class="text-sm font-medium truncate">
                    {{ account.name }}
                    <span v-if="account.ownerName && !account.isOwn" class="text-xs text-gray-500">· {{ account.ownerName }}</span>
                  </p>
                  <p class="text-xs text-gray-500 capitalize">{{ account.type.replace('_', ' ') }}</p>
                </div>
                <USelect
                  :model-value="account.visibility"
                  :items="visibilityOptions"
                  :disabled="!account.isOwn"
                  class="w-40"
                  @update:model-value="onAccountVisibilityChange(account.id, $event)"
                />
              </div>
            </div>
          </div>

          <div class="space-y-3">
            <h3 class="font-medium">Split Defaults</h3>
            <div class="rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-3">
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                <UFormField label="Global Default" class="sm:col-span-2">
                  <USelect v-model="splitGlobal.splitType" :items="splitTypeOptions" />
                </UFormField>
                <UFormField v-if="splitGlobal.splitType === 'custom'" label="Owner %">
                  <UInput v-model.number="splitGlobal.customPercentage" type="number" min="0" max="100" step="1" />
                </UFormField>
              </div>

              <div class="space-y-2">
                <div
                  v-for="override in splitCategoryOverrides"
                  :key="override.categoryId"
                  class="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
                >
                  <UFormField :label="override.categoryName" class="sm:col-span-2">
                    <USelect v-model="override.splitType" :items="splitTypeOptions" />
                  </UFormField>
                  <UFormField v-if="override.splitType === 'custom'" label="Owner %">
                    <UInput v-model.number="override.customPercentage" type="number" min="0" max="100" step="1" />
                  </UFormField>
                </div>
              </div>

              <div class="flex justify-end">
                <UButton :loading="savingSplitDefaults" @click="saveSplitDefaults">Save Split Defaults</UButton>
              </div>
            </div>
          </div>

          <div v-if="!isOwner" class="pt-2">
            <UButton color="error" variant="outline" :loading="leavingHousehold" @click="leaveCurrentHousehold">
              Leave Household
            </UButton>
          </div>
        </template>

        <template v-else>
          <div class="space-y-3">
            <p class="text-sm text-gray-500">
              You currently have a personal household only.
            </p>
            <p class="text-sm text-gray-500">
              Invite a partner from this section after creating your first household link.
            </p>
            <UButton size="sm" icon="i-heroicons-arrow-path" @click="fetchHousehold">Refresh</UButton>
          </div>
        </template>
      </UCard>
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
              :items="typeOptions"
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
              :items="visibilityOptions"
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

    <!-- Categories Section -->
    <section>
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-semibold">Categories</h2>
        <UButton icon="i-heroicons-plus" size="sm" @click="openCategoryEditor()">
          Add Category
        </UButton>
      </div>
      <p class="text-sm text-gray-500 mb-4">Create category groups and sub-categories. Only leaf categories can be assigned to transactions.</p>

      <UCard>
        <div v-if="categories.length === 0" class="text-sm text-gray-500 text-center py-4">
          No categories yet.
        </div>

        <div v-else class="space-y-4">
          <div
            v-for="group in categoryGroups"
            :key="group.parent.id"
            class="rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-2"
          >
            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0">
                <p class="font-medium text-sm truncate">{{ group.parent.name }}</p>
                <p class="text-xs text-gray-500">{{ group.children.length }} sub-categories</p>
              </div>
              <div class="flex gap-2">
                <UButton size="xs" variant="outline" icon="i-heroicons-pencil" @click="openCategoryEditor(group.parent)">
                  Edit
                </UButton>
                <UButton size="xs" color="error" variant="outline" icon="i-heroicons-trash" @click="openCategoryDelete(group.parent)">
                  Delete
                </UButton>
              </div>
            </div>

            <div class="space-y-2 pl-3 border-l border-gray-200 dark:border-gray-700">
              <div
                v-for="child in group.children"
                :key="child.id"
                class="flex items-center justify-between gap-2 rounded-md bg-gray-50 dark:bg-gray-800 px-3 py-2"
              >
                <p class="text-sm truncate">{{ child.name }}</p>
                <div class="flex gap-2">
                  <UButton size="xs" variant="outline" icon="i-heroicons-pencil" @click="openCategoryEditor(child)">
                    Edit
                  </UButton>
                  <UButton size="xs" color="error" variant="outline" icon="i-heroicons-trash" @click="openCategoryDelete(child)">
                    Delete
                  </UButton>
                </div>
              </div>
            </div>
          </div>

          <div v-if="ungroupedCategories.length > 0" class="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <p class="text-xs uppercase tracking-wide text-gray-500 mb-2">Ungrouped</p>
            <div class="space-y-2">
              <div
                v-for="category in ungroupedCategories"
                :key="category.id"
                class="flex items-center justify-between gap-2 rounded-md bg-gray-50 dark:bg-gray-800 px-3 py-2"
              >
                <p class="text-sm truncate">{{ category.name }}</p>
                <div class="flex gap-2">
                  <UButton size="xs" variant="outline" icon="i-heroicons-pencil" @click="openCategoryEditor(category)">
                    Edit
                  </UButton>
                  <UButton size="xs" color="error" variant="outline" icon="i-heroicons-trash" @click="openCategoryDelete(category)">
                    Delete
                  </UButton>
                </div>
              </div>
            </div>
          </div>
        </div>
      </UCard>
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
                :items="categorySelectOptions"
                placeholder="Select category"
              />
            </UFormField>
            <UButton :loading="addingRule" @click="addRule">Save Rule</UButton>
          </div>
          <p v-if="ruleError" class="text-red-500 text-sm mt-2">{{ ruleError }}</p>
        </div>
      </UCard>
    </section>

    <UModal v-model:open="showCategoryModal" :title="editingCategoryId ? 'Edit Category' : 'Add Category'">
      <template #body>
        <form class="space-y-3" @submit.prevent="saveCategory">
          <UFormField label="Name" required>
            <UInput v-model="categoryForm.name" placeholder="e.g. Restaurants" />
          </UFormField>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <UFormField label="Parent Group">
              <USelect
                v-model="categoryForm.parentId"
                :items="topLevelCategoryOptions"
                :disabled="editingCategoryHasChildren"
              />
            </UFormField>
            <UFormField label="Budget ($/month)">
              <UInput v-model.number="categoryForm.budgetAmount" type="number" min="0" step="0.01" />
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
            <UButton type="button" variant="outline" @click="showCategoryModal = false">Cancel</UButton>
            <UButton type="submit" :loading="savingCategory">Save Category</UButton>
          </div>
        </form>
      </template>
    </UModal>

    <UModal v-model:open="showCategoryDeleteModal" title="Delete Category">
      <template #body>
        <p class="text-gray-700 dark:text-gray-300">
          Delete <strong>{{ deletingCategoryTarget?.name }}</strong>? This will unassign it from related records.
        </p>
        <p v-if="categoryDeleteError" class="mt-2 text-sm text-red-500">{{ categoryDeleteError }}</p>
        <div class="flex justify-end gap-2 mt-4">
          <UButton variant="outline" @click="showCategoryDeleteModal = false">Cancel</UButton>
          <UButton color="error" :loading="deletingCategory" @click="deleteCategory">Delete</UButton>
        </div>
      </template>
    </UModal>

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

    <UModal v-model:open="showInviteModal" title="Invite Partner">
      <template #body>
        <div class="space-y-3">
          <UFormField label="Partner Email">
            <UInput v-model="inviteEmail" type="email" placeholder="partner@example.com" />
          </UFormField>
          <p v-if="inviteError" class="text-red-500 text-sm">{{ inviteError }}</p>
          <div v-if="latestInviteLink" class="rounded-lg bg-gray-50 dark:bg-gray-800 px-3 py-2">
            <p class="text-xs text-gray-500 mb-1">Share this link:</p>
            <div class="flex gap-2">
              <UInput :model-value="latestInviteLink" readonly class="flex-1" />
              <UButton size="sm" variant="outline" @click="copyInviteLink(latestInviteLink)">Copy</UButton>
            </div>
          </div>
          <div class="flex justify-end gap-2">
            <UButton variant="outline" @click="showInviteModal = false">Close</UButton>
            <UButton :loading="inviting" @click="sendInvite">Create Invite</UButton>
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import {
  buildGroupedLeafCategoryItems,
  buildTopLevelCategoryItems,
  getCategoryHierarchy,
  type CategoryOptionItem,
} from '../utils/categories'

definePageMeta({ middleware: 'auth' })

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
  const normalizedType = typeOptions.find((option) => option.label === account.type)?.value ?? account.type
  editingAccount.value = account
  form.value = {
    name: account.name,
    type: normalizedType,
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
    toast.add({ title: 'Household name updated', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Failed to update household name', color: 'error' })
  } finally {
    savingHouseholdName.value = false
  }
}

async function sendInvite() {
  if (!inviteEmail.value.trim()) {
    inviteError.value = 'Email is required.'
    return
  }
  inviting.value = true
  inviteError.value = ''
  try {
    const invite = await invitePartner(inviteEmail.value.trim())
    latestInviteLink.value = invite.inviteUrl
    toast.add({ title: 'Invitation created', color: 'success' })
  } catch (error: any) {
    inviteError.value = error?.data?.statusMessage ?? 'Failed to create invitation'
  } finally {
    inviting.value = false
  }
}

async function revokeHouseholdInvitation(id: string) {
  try {
    await revokeInvitation(id)
    toast.add({ title: 'Invitation revoked', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Failed to revoke invitation', color: 'error' })
  }
}

async function removeMemberFromHousehold(memberId: string) {
  try {
    await removeMember(memberId)
    toast.add({ title: 'Member removed', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Failed to remove member', color: 'error' })
  }
}

async function leaveCurrentHousehold() {
  leavingHousehold.value = true
  try {
    await leaveHousehold()
    await loadAccounts()
    toast.add({ title: 'You left the household', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Failed to leave household', color: 'error' })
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
    toast.add({ title: 'Account visibility updated', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Failed to update account visibility', color: 'error' })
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
    toast.add({ title: 'Split defaults updated', color: 'success' })
  } catch (error: any) {
    toast.add({ title: error?.data?.statusMessage ?? 'Failed to update split defaults', color: 'error' })
  } finally {
    savingSplitDefaults.value = false
  }
}

async function copyInviteLink(path: string) {
  try {
    const inviteUrl = `${window.location.origin}${path}`
    await navigator.clipboard.writeText(inviteUrl)
    toast.add({ title: 'Invite link copied', color: 'success' })
  } catch {
    toast.add({ title: 'Unable to copy invite link', color: 'error' })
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
const categoryForm = ref({
  name: '',
  parentId: '',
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
const categoryGroups = computed(() => categoryHierarchy.value.groups)
const ungroupedCategories = computed(() => categoryHierarchy.value.ungroupedLeaf)

const categorySelectOptions = computed(() =>
  buildGroupedLeafCategoryItems(categories.value),
)

const topLevelCategoryOptions = computed(() =>
  buildTopLevelCategoryItems(
    categories.value.filter(category => category.id !== editingCategoryId.value),
    {
      emptyOption: { label: 'No parent group', value: '' },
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
    parentId: category?.parentId ?? '',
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
    categoryFormError.value = 'Category name is required.'
    return
  }

  const makingShared =
    categoryForm.value.isHousehold
    && (!editingCategory.value || !editingCategory.value.isHousehold)

  if (!canCreateSharedCategory.value && makingShared) {
    categoryFormError.value = 'Only household owners can create shared categories.'
    return
  }

  savingCategory.value = true
  categoryFormError.value = ''

  const payload: Record<string, unknown> = {
    name: categoryForm.value.name.trim(),
    parentId: categoryForm.value.parentId || null,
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
    toast.add({ title: editingCategoryId.value ? 'Category updated' : 'Category created', color: 'success' })
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    categoryFormError.value = e?.data?.statusMessage ?? 'Failed to save category.'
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
    toast.add({ title: 'Category deleted', color: 'success' })
  } catch (err: unknown) {
    const e = err as { data?: { statusMessage?: string } }
    categoryDeleteError.value = e?.data?.statusMessage ?? 'Failed to delete category.'
  } finally {
    deletingCategory.value = false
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
  await Promise.all([
    loadAccounts(),
    loadSyncStatus(),
    loadCategories(),
    loadCategorizationRules(),
    fetchHousehold(),
  ])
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
</script>

<style scoped>
.settings-page :deep(button:not(:disabled)) {
  cursor: pointer;
}

.settings-page :deep(button:disabled) {
  cursor: not-allowed;
}
</style>
