<script setup lang="ts">
withDefaults(defineProps<{
  label: string
  valueClass?: string
  compact?: boolean
}>(), {
  valueClass: '',
  compact: false,
})
</script>

<template>
  <div class="bp-metric-chip" :class="{ '!py-1': compact }">
    <p class="bp-metric-label">{{ label }}</p>
    <p class="bp-metric-value" :class="valueClass">
      <slot />
    </p>
  </div>
</template>
