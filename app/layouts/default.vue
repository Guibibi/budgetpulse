<script setup lang="ts">
const { user, logout } = useAuth()
const { hasPartner, fetchHousehold } = useHousehold()
const route = useRoute()

const navLinks = computed(() => [
  { label: 'Dashboard', to: '/', icon: 'i-heroicons-home' },
  { label: 'Budget', to: '/budget', icon: 'i-heroicons-chart-bar-square' },
  { label: 'Savings', to: '/savings', icon: 'i-heroicons-banknotes' },
  { label: 'Debt', to: '/debt', icon: 'i-heroicons-credit-card' },
  { label: 'Subscriptions', to: '/subscriptions', icon: 'i-heroicons-arrow-path' },
  ...(hasPartner.value ? [{ label: 'Household', to: '/household', icon: 'i-heroicons-user-group' }] : []),
  { label: 'Transactions', to: '/transactions', icon: 'i-heroicons-arrows-right-left' },
  { label: 'Settings', to: '/settings', icon: 'i-heroicons-cog-6-tooth' },
])

function isActive(to: string) {
  if (to === '/') return route.path === '/'
  return route.path.startsWith(to)
}

async function handleLogout() {
  await logout()
}

onMounted(async () => {
  if (user.value) {
    await fetchHousehold()
  }
})
</script>

<template>
  <div class="flex h-screen bg-gray-50 dark:bg-gray-950 overflow-hidden">
    <!-- Sidebar -->
    <aside class="w-64 flex-shrink-0 flex flex-col bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800">
      <!-- Logo -->
      <div class="h-16 flex items-center px-6 border-b border-gray-200 dark:border-gray-800">
        <span class="text-xl font-bold text-gray-900 dark:text-white">BudgetPulse</span>
      </div>

      <!-- Nav -->
      <nav class="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <NuxtLink
          v-for="link in navLinks"
          :key="link.to"
          :to="link.to"
          class="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors"
          :class="isActive(link.to)
            ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400'
            : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white'"
        >
          <UIcon :name="link.icon" class="w-5 h-5 flex-shrink-0" />
          {{ link.label }}
        </NuxtLink>
      </nav>

      <!-- User section -->
      <div class="border-t border-gray-200 dark:border-gray-800 p-4">
        <div class="flex items-center gap-3">
          <UAvatar
            :alt="user?.name ?? ''"
            size="sm"
          />
          <div class="flex-1 min-w-0">
            <p class="text-sm font-medium text-gray-900 dark:text-white truncate">{{ user?.name }}</p>
            <p class="text-xs text-gray-500 dark:text-gray-400 truncate">{{ user?.email }}</p>
          </div>
          <UButton
            variant="ghost"
            color="neutral"
            icon="i-heroicons-arrow-right-on-rectangle"
            size="sm"
            aria-label="Logout"
            @click="handleLogout"
          />
        </div>
      </div>
    </aside>

    <!-- Main content -->
    <div class="flex-1 flex flex-col overflow-hidden">
      <!-- Top bar -->
      <header class="h-16 flex items-center justify-between px-6 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
        <h1 class="text-lg font-semibold text-gray-900 dark:text-white capitalize">
          {{ navLinks.find(l => isActive(l.to))?.label ?? 'Dashboard' }}
        </h1>
        <div class="flex items-center gap-2">
          <span class="text-sm text-gray-600 dark:text-gray-400">{{ user?.name }}</span>
          <UButton
            variant="soft"
            color="neutral"
            size="sm"
            @click="handleLogout"
          >
            Logout
          </UButton>
        </div>
      </header>

      <!-- Page content -->
      <main class="flex-1 overflow-y-auto p-6">
        <slot />
      </main>
    </div>
  </div>
</template>
