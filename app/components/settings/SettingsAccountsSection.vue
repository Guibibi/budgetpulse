<template>
  <section id="accounts" class="settings-section">
    <div class="section-header">
      <div>
        <p class="section-kicker">Money sources</p>
        <h2 class="section-title">Accounts</h2>
        <p class="section-copy">Add the checking, savings, and credit accounts your budget depends on.</p>
      </div>
      <UButton icon="i-heroicons-plus" size="sm" @click="emit('add')">Add Account</UButton>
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
              @click="emit('edit', row.original)"
            >
              Edit
            </UButton>
            <UButton
              size="xs"
              color="error"
              variant="outline"
              icon="i-heroicons-trash"
              :disabled="!row.original.isOwn"
              @click="emit('delete', row.original)"
            >
              Delete
            </UButton>
          </div>
        </template>
      </UTable>
    </div>
  </section>
</template>

<script setup lang="ts">
interface AccountItem {
  id: string
  name: string
  type: string
  balance: number
  creditLimit: number | null
  interestRate: number | null
  isOwn?: boolean
}

interface TableColumn {
  accessorKey?: string
  id?: string
  header: string
}

defineProps<{
  accounts: AccountItem[]
  accountRows: AccountItem[]
  columns: TableColumn[]
  formatDollars: (value: number) => string
}>()

const emit = defineEmits<{
  add: []
  edit: [account: AccountItem]
  delete: [account: AccountItem]
}>()
</script>
