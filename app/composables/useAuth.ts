interface AuthUser {
  id: string
  name: string
  email: string
  householdId: string | null
  householdName: string | null
  role: 'owner' | 'partner'
}

const user = ref<AuthUser | null>(null)

export function useAuth() {
  const router = useRouter()

  const isLoggedIn = computed(() => user.value !== null)

  async function fetchMe() {
    try {
      const headers = useRequestHeaders(['cookie'])
      const data = await $fetch<{ user: AuthUser }>('/api/auth/me', { headers })
      user.value = data.user
    }
    catch {
      user.value = null
    }
  }

  async function login(email: string, password: string, redirectTo = '/') {
    const data = await $fetch<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    user.value = data.user
    await router.push(redirectTo)
  }

  async function register(name: string, email: string, password: string, redirectTo = '/') {
    const data = await $fetch<{ user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: { name, email, password },
    })
    user.value = data.user
    await router.push(redirectTo)
  }

  async function logout() {
    await $fetch('/api/auth/logout', { method: 'POST' })
    user.value = null
    await router.push('/login')
  }

  return { user, isLoggedIn, login, register, logout, fetchMe }
}
