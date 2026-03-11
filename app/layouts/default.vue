<script setup lang="ts">
const { user, logout } = useAuth()
const { hasPartner, fetchHousehold } = useHousehold()
const route = useRoute()
const impulseCheck = useImpulse()
const LazyImpulseCheck = defineAsyncComponent(() => import('~/components/ImpulseCheck.vue'))

interface NavItem {
  label: string
  to: string
  icon: string
}

const financeLinks: NavItem[] = [
  { label: 'Budget', to: '/budget', icon: 'i-heroicons-chart-bar-square' },
  { label: 'Transactions', to: '/transactions', icon: 'i-heroicons-arrows-right-left' },
  { label: 'Subscriptions', to: '/subscriptions', icon: 'i-heroicons-arrow-path' },
  { label: 'Savings', to: '/savings', icon: 'i-heroicons-banknotes' },
  { label: 'Debt', to: '/debt', icon: 'i-heroicons-credit-card' },
]

const primaryLinks = computed<NavItem[]>(() => [
  { label: 'Home', to: '/', icon: 'i-heroicons-home' },
  { label: 'Finances', to: '/budget', icon: 'i-heroicons-wallet' },
  ...(hasPartner.value ? [{ label: 'Household', to: '/household', icon: 'i-heroicons-user-group' }] : []),
  { label: 'Setup', to: '/settings', icon: 'i-heroicons-cog-6-tooth' },
])

const mobileTabs: NavItem[] = [
  { label: 'Home', to: '/', icon: 'i-heroicons-home' },
  { label: 'Budget', to: '/budget', icon: 'i-heroicons-chart-bar-square' },
  { label: 'Txns', to: '/transactions', icon: 'i-heroicons-arrows-right-left' },
]

const moreLinks = computed<NavItem[]>(() => [
  { label: 'Subscriptions', to: '/subscriptions', icon: 'i-heroicons-arrow-path' },
  { label: 'Savings', to: '/savings', icon: 'i-heroicons-banknotes' },
  { label: 'Debt', to: '/debt', icon: 'i-heroicons-credit-card' },
  ...(hasPartner.value ? [{ label: 'Household', to: '/household', icon: 'i-heroicons-user-group' }] : []),
  { label: 'Settings', to: '/settings', icon: 'i-heroicons-cog-6-tooth' },
])

const mobileMenuOpen = ref(false)

function matchesRoute(to: string) {
  if (to === '/') return route.path === '/'
  return route.path === to || route.path.startsWith(`${to}/`)
}

function isFinanceRoute() {
  return financeLinks.some(link => matchesRoute(link.to))
}

function isPrimaryActive(link: NavItem) {
  if (link.to === '/budget') return isFinanceRoute()
  return matchesRoute(link.to)
}

function isSecondaryActive(link: NavItem) {
  return matchesRoute(link.to)
}

const activePrimaryLabel = computed(() => {
  const active = primaryLinks.value.find(link => isPrimaryActive(link))
  return active?.label ?? 'BudgetPulse'
})

async function handleLogout() {
  mobileMenuOpen.value = false
  await logout()
}

function closeMobileMenu() {
  mobileMenuOpen.value = false
}

function openImpulseCheck() {
  mobileMenuOpen.value = false
  impulseCheck.openModal()
}

watch(
  () => route.fullPath,
  () => {
    mobileMenuOpen.value = false
  },
)

onMounted(async () => {
  if (user.value) {
    await fetchHousehold()
  }
})
</script>

<template>
  <div class="bp-shell">
    <header class="bp-shell-header">
      <div class="bp-shell-row bp-shell-row-main">
        <NuxtLink to="/" class="bp-brand">
          <span class="bp-brand-mark">
            <UIcon name="i-heroicons-currency-dollar" class="h-3.5 w-3.5" />
          </span>
          <div class="bp-brand-copy">
            <p class="bp-brand-title">BudgetPulse</p>
            <p class="bp-brand-subtitle">{{ activePrimaryLabel }}</p>
          </div>
        </NuxtLink>

        <nav class="bp-primary-nav hidden md:flex" aria-label="Primary navigation">
          <NuxtLink
            v-for="link in primaryLinks"
            :key="link.to"
            :to="link.to"
            class="bp-primary-link"
            :data-active="isPrimaryActive(link)"
          >
            {{ link.label }}
          </NuxtLink>
        </nav>

        <div class="bp-user-cluster">
          <UButton
            class="md:hidden"
            color="neutral"
            variant="ghost"
            icon="i-heroicons-ellipsis-horizontal-circle"
            aria-label="Open more options"
            @click="mobileMenuOpen = !mobileMenuOpen"
          />
          <div class="bp-user-card hidden lg:flex">
            <UAvatar :alt="user?.name ?? ''" size="xs" />
            <div class="min-w-0">
              <p class="bp-user-name">{{ user?.name }}</p>
              <p class="bp-user-email">{{ user?.email }}</p>
            </div>
          </div>
          <UButton
            class="hidden md:inline-flex"
            variant="soft"
            color="neutral"
            size="sm"
            icon="i-heroicons-arrow-right-on-rectangle"
            @click="handleLogout"
          >
            Logout
          </UButton>
        </div>
      </div>

      <div v-if="isFinanceRoute()" class="bp-shell-row bp-shell-row-secondary hidden md:flex">
        <nav class="bp-secondary-nav" aria-label="Finance navigation">
          <NuxtLink
            v-for="link in financeLinks"
            :key="link.to"
            :to="link.to"
            class="bp-secondary-link"
            :data-active="isSecondaryActive(link)"
          >
            <UIcon :name="link.icon" class="h-3.5 w-3.5" />
            {{ link.label }}
          </NuxtLink>
          <button type="button" class="bp-secondary-link bp-secondary-action" @click="openImpulseCheck">
            <UIcon name="i-heroicons-sparkles" class="h-3.5 w-3.5" />
            Impulse Check
          </button>
        </nav>
      </div>
    </header>

    <main class="bp-shell-main">
      <slot />
    </main>

    <nav class="bp-mobile-tabs" aria-label="Bottom navigation">
      <NuxtLink
        v-for="tab in mobileTabs"
        :key="tab.to"
        :to="tab.to"
        class="bp-mobile-tab"
        :data-active="matchesRoute(tab.to)"
      >
        <UIcon :name="tab.icon" class="h-4 w-4" />
        <span>{{ tab.label }}</span>
      </NuxtLink>
      <button type="button" class="bp-mobile-tab" :data-active="mobileMenuOpen" @click="mobileMenuOpen = !mobileMenuOpen">
        <UIcon name="i-heroicons-ellipsis-horizontal" class="h-4 w-4" />
        <span>More</span>
      </button>
    </nav>

    <transition name="bp-sheet">
      <div
        v-if="mobileMenuOpen"
        class="bp-mobile-sheet-wrap md:hidden"
        @click.self="closeMobileMenu"
      >
        <section class="bp-mobile-sheet">
          <p class="bp-mobile-sheet-kicker">More destinations</p>
          <div class="bp-mobile-sheet-links">
            <NuxtLink
              v-for="link in moreLinks"
              :key="link.to"
              :to="link.to"
              class="bp-mobile-sheet-link"
              :data-active="matchesRoute(link.to)"
              @click="closeMobileMenu"
            >
              <UIcon :name="link.icon" class="h-4 w-4" />
              {{ link.label }}
            </NuxtLink>
            <button type="button" class="bp-mobile-sheet-link bp-mobile-sheet-action" @click="openImpulseCheck">
              <UIcon name="i-heroicons-sparkles" class="h-4 w-4" />
              Impulse Check
            </button>
          </div>
          <UButton
            color="neutral"
            variant="soft"
            icon="i-heroicons-arrow-right-on-rectangle"
            block
            @click="handleLogout"
          >
            Logout
          </UButton>
        </section>
      </div>
    </transition>

    <LazyImpulseCheck v-if="impulseCheck.open" />
  </div>
</template>

<style scoped>
.bp-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(circle at 88% -12%, color-mix(in oklch, var(--color-primary-500) 9%, transparent) 0%, transparent 43%),
    linear-gradient(180deg, color-mix(in oklch, var(--color-gray-950) 96%, black), color-mix(in oklch, var(--color-gray-900) 92%, var(--color-primary-900) 7%));
}

.bp-shell-header {
  position: sticky;
  top: 0;
  z-index: 40;
  border-bottom: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  background: color-mix(in oklch, var(--color-gray-950) 86%, var(--color-primary-900) 10%);
  backdrop-filter: blur(11px);
}

.bp-shell-row {
  width: min(100%, 120rem);
  margin-inline: auto;
  padding-inline: clamp(0.75rem, 1.7vw, 1.3rem);
}

.bp-shell-row-main {
  min-height: 3.6rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.bp-shell-row-secondary {
  min-height: 2.7rem;
  display: flex;
  align-items: center;
  border-top: 1px solid color-mix(in oklch, var(--color-gray-300) 10%, transparent);
}

.bp-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.bp-brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.35rem;
  height: 1.35rem;
  border-radius: 999px;
  border: 1px solid color-mix(in oklch, var(--color-primary-500) 62%, var(--color-gray-300));
  color: color-mix(in oklch, var(--color-primary-200) 82%, var(--color-gray-100));
  background: color-mix(in oklch, var(--color-primary-900) 58%, var(--color-gray-900));
}

.bp-brand-copy {
  min-width: 0;
}

.bp-brand-title {
  font-size: 0.85rem;
  font-weight: 620;
  letter-spacing: 0.01em;
  color: var(--color-gray-100);
  line-height: 1.1;
}

.bp-brand-subtitle {
  margin-top: 0.08rem;
  font-size: 0.66rem;
  color: var(--color-gray-500);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.bp-primary-nav {
  align-items: center;
  gap: 0.26rem;
}

.bp-primary-link {
  padding: 0.42rem 0.62rem;
  border-radius: 0.52rem;
  font-size: 0.72rem;
  font-weight: 610;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-gray-400);
  transition: background-color 180ms ease, color 180ms ease;
}

.bp-primary-link[data-active='true'] {
  color: color-mix(in oklch, var(--color-primary-200) 86%, var(--color-gray-100));
  background: color-mix(in oklch, var(--color-primary-800) 34%, var(--color-gray-900));
}

.bp-primary-link:hover {
  background: color-mix(in oklch, var(--color-gray-900) 80%, var(--color-primary-800) 18%);
  color: var(--color-gray-200);
}

.bp-secondary-nav {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
}

.bp-secondary-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.34rem 0.56rem;
  border-radius: 0.48rem;
  font-size: 0.72rem;
  color: var(--color-gray-400);
  transition: background-color 180ms ease, color 180ms ease;
}

.bp-secondary-link[data-active='true'] {
  color: color-mix(in oklch, var(--color-primary-200) 80%, var(--color-gray-100));
  background: color-mix(in oklch, var(--color-primary-800) 28%, var(--color-gray-900));
}

.bp-secondary-link:hover {
  color: var(--color-gray-200);
  background: color-mix(in oklch, var(--color-primary-900) 24%, var(--color-gray-900));
}

.bp-secondary-action {
  border: 0;
  cursor: pointer;
}

.bp-user-cluster {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.bp-user-card {
  align-items: center;
  gap: 0.4rem;
  border-radius: 0.62rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 89%, var(--color-primary-900) 8%);
  padding: 0.2rem 0.4rem;
}

.bp-user-name {
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--color-gray-200);
  line-height: 1.1;
}

.bp-user-email {
  margin-top: 0.08rem;
  max-width: 11rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 0.62rem;
  color: var(--color-gray-500);
  line-height: 1.1;
}

.bp-shell-main {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: calc(4.8rem + env(safe-area-inset-bottom));
}

.bp-mobile-tabs {
  position: fixed;
  left: 0.5rem;
  right: 0.5rem;
  bottom: max(0.5rem, env(safe-area-inset-bottom));
  z-index: 50;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.28rem;
  padding: 0.3rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  border-radius: 0.84rem;
  background: color-mix(in oklch, var(--color-gray-950) 85%, var(--color-primary-900) 12%);
  backdrop-filter: blur(12px);
}

.bp-mobile-tab {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.15rem;
  border: 0;
  border-radius: 0.56rem;
  min-height: 2.35rem;
  color: var(--color-gray-400);
  font-size: 0.62rem;
  font-weight: 580;
  letter-spacing: 0.04em;
  transition: color 150ms ease, background-color 150ms ease;
}

.bp-mobile-tab[data-active='true'] {
  color: color-mix(in oklch, var(--color-primary-200) 84%, var(--color-gray-100));
  background: color-mix(in oklch, var(--color-primary-800) 32%, var(--color-gray-900));
}

.bp-mobile-sheet-wrap {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: color-mix(in oklch, black 56%, transparent);
  display: grid;
  align-items: end;
}

.bp-mobile-sheet {
  border-top-left-radius: 1rem;
  border-top-right-radius: 1rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 14%, transparent);
  border-bottom: 0;
  background:
    linear-gradient(
      168deg,
      color-mix(in oklch, var(--color-gray-950) 92%, black),
      color-mix(in oklch, var(--color-gray-900) 86%, var(--color-primary-900) 9%)
    );
  padding: 1rem 1rem calc(1.1rem + env(safe-area-inset-bottom));
}

.bp-mobile-sheet-kicker {
  font-size: 0.66rem;
  font-weight: 610;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--color-gray-500);
}

.bp-mobile-sheet-links {
  margin-top: 0.6rem;
  margin-bottom: 0.8rem;
  display: grid;
  gap: 0.28rem;
}

.bp-mobile-sheet-link {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.64rem;
  border: 1px solid color-mix(in oklch, var(--color-gray-300) 11%, transparent);
  background: color-mix(in oklch, var(--color-gray-900) 89%, var(--color-primary-900) 8%);
  color: var(--color-gray-200);
  font-size: 0.82rem;
  padding: 0.56rem 0.66rem;
}

.bp-mobile-sheet-link[data-active='true'] {
  border-color: color-mix(in oklch, var(--color-primary-400) 44%, var(--color-gray-300));
  color: color-mix(in oklch, var(--color-primary-200) 82%, var(--color-gray-100));
}

.bp-mobile-sheet-action {
  width: 100%;
  text-align: left;
  cursor: pointer;
}

.bp-sheet-enter-active,
.bp-sheet-leave-active {
  transition: opacity 200ms ease;
}

.bp-sheet-enter-active .bp-mobile-sheet,
.bp-sheet-leave-active .bp-mobile-sheet {
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.bp-sheet-enter-from,
.bp-sheet-leave-to {
  opacity: 0;
}

.bp-sheet-enter-from .bp-mobile-sheet,
.bp-sheet-leave-to .bp-mobile-sheet {
  transform: translateY(1rem);
}

@media (max-width: 47.99rem) {
  .bp-brand-subtitle {
    display: none;
  }
}

@media (min-width: 48rem) {
  .bp-shell-main {
    padding-bottom: 0;
  }

  .bp-mobile-tabs {
    display: none !important;
  }
}
</style>
