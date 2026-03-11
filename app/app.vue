<script setup lang="ts">
useHead({
  titleTemplate: titleChunk => titleChunk ? `BudgetPulse - ${titleChunk}` : 'BudgetPulse',
})
</script>

<template>
  <UApp>
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage :transition="{ name: 'bp-page', mode: 'out-in' }" />
    </NuxtLayout>
  </UApp>
</template>
