<script setup lang="ts">
definePageMeta({ layout: false, middleware: 'guest', title: 'Login' })

const { login, register } = useAuth()
const route = useRoute()

const mode = ref<'login' | 'register'>('login')

const name = ref('')
const email = ref('')
const password = ref('')
const errorMsg = ref('')
const loading = ref(false)

async function handleSubmit() {
  errorMsg.value = ''
  loading.value = true
  try {
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    if (mode.value === 'login') {
      await login(email.value, password.value, redirect)
    }
    else {
      await register(name.value, email.value, password.value, redirect)
    }
  }
  catch (err: any) {
    errorMsg.value = err?.data?.statusMessage ?? err?.message ?? 'Could not sign you in right now. Please try again.'
  }
  finally {
    loading.value = false
  }
}

function switchMode(m: 'login' | 'register') {
  mode.value = m
  errorMsg.value = ''
}
</script>

<template>
  <div class="bp-auth-shell">
    <UCard class="bp-surface-panel bp-accent-rail bp-auth-card">
      <template #header>
        <div class="text-center">
          <h1 class="text-[1.45rem] font-semibold tracking-tight text-gray-100">BudgetPulse</h1>
          <p class="mt-1 text-[0.78rem] text-gray-400">
            {{ mode === 'login' ? 'Sign in to your account' : 'Create your account' }}
          </p>
        </div>
      </template>

      <div class="mb-3.5 flex overflow-hidden rounded-lg border border-gray-700/80">
        <button
          type="button"
          class="flex-1 py-1.5 text-[0.76rem] font-semibold uppercase tracking-[0.08em] transition-colors"
          :class="mode === 'login'
            ? 'bg-primary-600 text-primary-50'
            : 'bg-transparent text-gray-400 hover:bg-gray-900/80'"
          @click="switchMode('login')"
        >
          Sign In
        </button>
        <button
          type="button"
          class="flex-1 py-1.5 text-[0.76rem] font-semibold uppercase tracking-[0.08em] transition-colors"
          :class="mode === 'register'
            ? 'bg-primary-600 text-primary-50'
            : 'bg-transparent text-gray-400 hover:bg-gray-900/80'"
          @click="switchMode('register')"
        >
          Register
        </button>
      </div>

      <form class="space-y-2.5" @submit.prevent="handleSubmit">
        <UFormField v-if="mode === 'register'" label="Name">
          <UInput
            v-model="name"
            placeholder="Your name"
            autocomplete="name"
            required
            size="sm"
            class="w-full"
          />
        </UFormField>

        <UFormField label="Email">
          <UInput
            v-model="email"
            type="email"
            placeholder="you@example.com"
            autocomplete="email"
            required
            size="sm"
            class="w-full"
          />
        </UFormField>

        <UFormField label="Password">
          <UInput
            v-model="password"
            type="password"
            placeholder="••••••••"
            :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
            required
            size="sm"
            class="w-full"
          />
        </UFormField>

        <UAlert
          v-if="errorMsg"
          color="error"
          :description="errorMsg"
          class="mt-2"
        />

        <UButton
          type="submit"
          size="sm"
          class="w-full justify-center"
          :loading="loading"
        >
          {{ mode === 'login' ? 'Sign In' : 'Create Account' }}
        </UButton>
      </form>

      <template #footer>
        <p class="text-center text-xs text-gray-400">
          <template v-if="mode === 'login'">
            Don't have an account?
            <button type="button" class="font-medium text-primary-300 hover:underline" @click="switchMode('register')">Register</button>
          </template>
          <template v-else>
            Already have an account?
            <button type="button" class="font-medium text-primary-300 hover:underline" @click="switchMode('login')">Sign In</button>
          </template>
        </p>
      </template>
    </UCard>
  </div>
</template>

<style scoped>
.bp-auth-shell {
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 0.75rem;
  background:
    radial-gradient(circle at 80% -5%, color-mix(in oklch, var(--color-primary-500) 14%, transparent) 0%, transparent 40%),
    linear-gradient(180deg, color-mix(in oklch, var(--color-gray-950) 96%, black), color-mix(in oklch, var(--color-gray-900) 90%, var(--color-primary-900) 7%));
}

.bp-auth-card {
  width: min(100%, 26.5rem);
}

.bp-auth-card :deep([data-slot='header']) {
  padding: 0.8rem 0.9rem 0.55rem;
}

.bp-auth-card :deep([data-slot='body']) {
  padding: 0.65rem 0.9rem 0.8rem;
}

.bp-auth-card :deep([data-slot='footer']) {
  padding: 0.6rem 0.9rem 0.75rem;
}
</style>
