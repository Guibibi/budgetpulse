<script setup lang="ts">
type SplitType = 'equal' | 'custom' | 'mine' | 'theirs'

const { currentSplitType = null } = defineProps<{
  transactionId: string
  currentSplitType: SplitType | null
  amount: number
}>()

const emit = defineEmits<{
  'update:splitType': [value: SplitType]
}>()

const selected = ref<SplitType>((currentSplitType ?? 'equal') as SplitType)

watch(
  () => currentSplitType,
  (value) => {
    selected.value = (value ?? 'equal') as SplitType
  },
)

const options = [
  { label: '50/50', value: 'equal' },
  { label: 'Custom', value: 'custom' },
  { label: 'Mine', value: 'mine' },
  { label: 'Theirs', value: 'theirs' },
]

function onChange(value: unknown) {
  const normalized = typeof value === 'string'
    ? value
    : (value && typeof value === 'object' && 'value' in value ? String((value as any).value) : '')

  if (!normalized) return
  selected.value = normalized as SplitType
  emit('update:splitType', normalized as SplitType)
}
</script>

<template>
  <USelect
    :model-value="selected"
    :options="options"
    size="xs"
    class="w-28"
    @update:model-value="onChange"
  />
</template>
