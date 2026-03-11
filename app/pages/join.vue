<script setup lang="ts">
definePageMeta({ layout: 'default', title: 'Join Household' })

const route = useRoute()
const router = useRouter()
const toast = useToast()
const { isLoggedIn, fetchMe } = useAuth()

interface InvitationDetails {
  id: string
  email: string
  token: string
  status: 'pending' | 'accepted' | 'expired' | 'revoked'
  expiresAt: string
  householdId: string
  householdName: string
  invitedByName: string
  canAccept: boolean
}

const token = computed(() => typeof route.query.token === 'string' ? route.query.token : '')
const loading = ref(true)
const accepting = ref(false)
const errorMessage = ref('')
const invitation = ref<InvitationDetails | null>(null)

async function loadInvitation() {
  if (!token.value) {
    errorMessage.value = 'This invite link is missing required details.'
    loading.value = false
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const data = await $fetch<{ invitation: InvitationDetails }>('/api/household/invitations/validate', {
      params: { token: token.value },
    })
    invitation.value = data.invitation
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'This invitation link is invalid or has expired.'
  } finally {
    loading.value = false
  }
}

async function acceptInvitation() {
  if (!token.value) return

  accepting.value = true
  errorMessage.value = ''
  try {
    await $fetch('/api/household/join', {
      method: 'POST',
      body: { token: token.value },
    })
    await fetchMe()
    toast.add({ title: 'You joined the household.', color: 'success' })
    await router.push('/')
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Could not join this household. Please try again.'
  } finally {
    accepting.value = false
  }
}

onMounted(async () => {
  if (!isLoggedIn.value) {
    await fetchMe()
  }

  if (!isLoggedIn.value) {
    await navigateTo(`/login?redirect=${encodeURIComponent(route.fullPath)}`)
    return
  }

  await loadInvitation()
})
</script>

<template>
  <div class="bp-page-shell bp-page-shell--compact space-y-4">
    <UCard class="bp-surface-panel bp-accent-rail">
      <template #header>
        <h1 class="text-lg font-semibold text-gray-100">Join Household</h1>
      </template>

      <div v-if="loading" class="py-4 text-center text-sm text-gray-400">
        Checking invitation details...
      </div>

      <div v-else-if="errorMessage" class="space-y-3">
        <UAlert color="error" :description="errorMessage" />
      </div>

      <div v-else-if="invitation" class="space-y-2.5">
        <p class="text-sm text-gray-200">
          <strong>{{ invitation.invitedByName }}</strong> invited you to join
          <strong>{{ invitation.householdName }}</strong>.
        </p>

        <p class="text-xs text-gray-500">
          Sent to {{ invitation.email }} · Expires {{ new Date(invitation.expiresAt).toLocaleDateString('en-US') }}
        </p>

        <UAlert
          v-if="invitation.status !== 'pending'"
          color="warning"
          :description="`This invitation is ${invitation.status}.`"
        />

        <div class="flex justify-end">
          <UButton
            size="sm"
            :disabled="!invitation.canAccept || invitation.status !== 'pending'"
            :loading="accepting"
            @click="acceptInvitation"
          >
            Accept Invitation
          </UButton>
        </div>
      </div>
    </UCard>
  </div>
</template>
