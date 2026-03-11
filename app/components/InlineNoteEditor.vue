<template>
  <div v-if="editing" class="tx-note-inline" @click.stop>
    <UInput
      v-model="localValue"
      size="xs"
      class="tx-note-inline-input"
      placeholder="Add a note..."
      @keyup.enter="save"
      @keyup.escape="cancel"
      @blur="save"
    />
  </div>
  <button
    v-else
    type="button"
    :class="buttonClass"
    @click.stop="startEdit"
  >
    <span v-if="modelValue" :class="textClass" :title="modelValue">
      {{ modelValue }}
    </span>
    <span v-else class="tx-note-placeholder" :class="placeholderExtraClass">
      <UIcon name="i-heroicons-pencil-square" class="h-3 w-3" />
      Add note
    </span>
  </button>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{
  modelValue: string | null
  buttonClass?: string
  textClass?: string
  placeholderExtraClass?: string
}>(), {
  buttonClass: 'tx-note-cell-btn',
  textClass: 'tx-note-text',
  placeholderExtraClass: '',
})

const emit = defineEmits<{
  'update:modelValue': [value: string | null]
}>()

const editing = ref(false)
const localValue = ref('')

function startEdit() {
  localValue.value = props.modelValue ?? ''
  editing.value = true
  nextTick(() => {
    const el = document.querySelector<HTMLInputElement>('.tx-note-inline-input input')
    el?.focus()
  })
}

function cancel() {
  editing.value = false
  localValue.value = ''
}

function save() {
  if (!editing.value) return
  const trimmed = localValue.value.trim() || null
  editing.value = false
  localValue.value = ''
  if (trimmed !== props.modelValue) {
    emit('update:modelValue', trimmed)
  }
}
</script>
