<script setup lang="ts">
withDefaults(defineProps<{
  as?: 'section' | 'div' | 'article'
}>(), {
  as: 'section',
})
</script>

<template>
  <component :is="as" class="bp-surface-panel bp-accent-rail p-2.5 sm:p-3">
    <slot />
  </component>
</template>
