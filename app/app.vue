<script setup lang="ts">
useHead({
  titleTemplate: titleChunk => titleChunk ? `BudgetPulse - ${titleChunk}` : 'BudgetPulse',
})
</script>

<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage :transition="{ name: 'bp-page', mode: 'out-in' }" />
    </NuxtLayout>
  </div>
</template>
