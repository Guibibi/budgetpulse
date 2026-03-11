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
  <div class="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4">
    <UCard class="w-full max-w-md">
      <template #header>
        <div class="text-center">
          <h1 class="text-2xl font-bold text-gray-900 dark:text-white">BudgetPulse</h1>
          <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {{ mode === 'login' ? 'Sign in to your account' : 'Create your account' }}
          </p>
        </div>
      </template>

      <div class="flex mb-6 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
        <button
          type="button"
          class="flex-1 py-2 text-sm font-medium transition-colors"
          :class="mode === 'login'
            ? 'bg-primary-500 text-white'
            : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'"
          @click="switchMode('login')"
        >
          Sign In
        </button>
        <button
          type="button"
          class="flex-1 py-2 text-sm font-medium transition-colors"
          :class="mode === 'register'
            ? 'bg-primary-500 text-white'
            : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'"
          @click="switchMode('register')"
        >
          Register
        </button>
      </div>

      <form class="space-y-4" @submit.prevent="handleSubmit">
        <UFormField v-if="mode === 'register'" label="Name">
          <UInput
            v-model="name"
            placeholder="Your name"
            autocomplete="name"
            required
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
          class="w-full justify-center"
          :loading="loading"
        >
          {{ mode === 'login' ? 'Sign In' : 'Create Account' }}
        </UButton>
      </form>

      <template #footer>
        <p class="text-center text-sm text-gray-500 dark:text-gray-400">
          <template v-if="mode === 'login'">
            Don't have an account?
            <button type="button" class="text-primary-500 font-medium hover:underline" @click="switchMode('register')">Register</button>
          </template>
          <template v-else>
            Already have an account?
            <button type="button" class="text-primary-500 font-medium hover:underline" @click="switchMode('login')">Sign In</button>
          </template>
        </p>
      </template>
    </UCard>
  </div>
</template>
