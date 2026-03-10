<script setup lang="ts">
useHead({
  titleTemplate: titleChunk => titleChunk ? `BudgetPulse - ${titleChunk}` : 'BudgetPulse',
})
</script>

<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
</template>
