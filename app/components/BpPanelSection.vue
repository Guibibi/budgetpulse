<script setup lang="ts">
withDefaults(defineProps<{
  as?: 'section' | 'div' | 'article'
}>(), {
  as: 'section',
})
</script>

<template>
  <component :is="as" class="bp-surface-panel bp-accent-rail p-4 sm:p-5">
    <slot />
  </component>
</template>
