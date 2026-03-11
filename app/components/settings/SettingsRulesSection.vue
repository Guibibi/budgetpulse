<template>
  <section id="rules" class="settings-section">
    <div class="section-header">
      <div>
        <p class="section-kicker">Automation</p>
        <h2 class="section-title">Auto-Categorization Rules</h2>
        <p class="section-copy">Create keyword rules that automatically categorize synced transactions.</p>
      </div>
    </div>
    <p class="text-sm text-gray-500 mb-3">
      When a transaction description matches a rule pattern, it will be categorized automatically during sync.
    </p>

    <UCard class="settings-card">
      <UTable v-if="categorizationRules.length > 0" :data="categorizationRules" :columns="rulesColumns">
        <template #actions-cell="{ row }">
          <UButton size="xs" color="error" variant="outline" icon="i-heroicons-trash" @click="emit('deleteRule', row.original.id)">
            Delete
          </UButton>
        </template>
      </UTable>
      <p v-else class="py-3 text-center text-sm text-gray-500">No rules yet. Add one below.</p>

      <div class="mt-3 border-t border-gray-200 pt-3 dark:border-gray-700">
        <div class="flex flex-wrap items-end gap-3">
          <UFormField label="Pattern" class="flex-1 min-w-40">
            <UInput
              :model-value="newRule.pattern"
              size="sm"
              placeholder="e.g. STARBUCKS"
              @update:model-value="emit('updatePattern', typeof $event === 'string' ? $event : '')"
            />
          </UFormField>
          <UFormField label="Category" class="flex-1 min-w-40">
            <USelect
              :model-value="newRule.categoryId"
              size="sm"
              :items="categorySelectOptions"
              placeholder="Select category"
              @update:model-value="emit('updateCategoryId', typeof $event === 'string' ? $event : '')"
            />
          </UFormField>
          <UButton size="sm" :loading="addingRule" @click="emit('addRule')">Save Rule</UButton>
        </div>
        <p v-if="ruleError" class="text-red-500 text-sm mt-2">{{ ruleError }}</p>
      </div>
    </UCard>
  </section>
</template>

<script setup lang="ts">
interface CategorizationRule {
  id: string
  pattern: string
  categoryId: string
  categoryName: string
  createdAt: string
}

interface RuleColumn {
  accessorKey?: string
  id?: string
  header: string
}

interface CategorySelectOption {
  label: string
  value: string
}

interface NewRuleState {
  pattern: string
  categoryId: string
}

defineProps<{
  categorizationRules: CategorizationRule[]
  rulesColumns: RuleColumn[]
  newRule: NewRuleState
  categorySelectOptions: CategorySelectOption[]
  addingRule: boolean
  ruleError: string
}>()

const emit = defineEmits<{
  deleteRule: [id: string]
  updatePattern: [value: string]
  updateCategoryId: [value: string]
  addRule: []
}>()
</script>
