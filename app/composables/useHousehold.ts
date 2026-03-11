interface HouseholdMemberResponse {
  id: string
  name: string
  email: string
  role: 'owner' | 'partner'
  createdAt: string
}

interface HouseholdResponse {
  id: string
  name: string
  members: HouseholdMemberResponse[]
  createdAt: string
}

type SplitType = 'equal' | 'custom' | 'mine' | 'theirs'

interface SplitDefault {
  id?: string
  categoryId: string | null
  categoryName: string | null
  splitType: SplitType
  customPercentage: number | null
}

interface SplitDefaultInput {
  globalDefault: {
    splitType: SplitType
    customPercentage?: number
  }
  categoryOverrides: Array<{
    categoryId: string
    splitType: SplitType
    customPercentage?: number
  }>
}

interface Invitation {
  id: string
  email: string
  token: string
  expiresAt: string
  status: 'pending' | 'accepted' | 'expired' | 'revoked'
  inviteUrl: string
}

const household = ref<HouseholdResponse | null>(null)
const members = ref<HouseholdMemberResponse[]>([])
const splitDefaults = ref<SplitDefault[]>([])
const invitations = ref<Invitation[]>([])
const pending = ref(false)
const householdCachedForUserId = ref<string | null>(null)
const lastFetchedAt = ref(0)

const HOUSEHOLD_CACHE_TTL_MS = 30_000

let fetchHouseholdPromise: Promise<void> | null = null

export function useHousehold() {
  const toast = useToast()
  const { user } = useAuth()

  async function fetchHousehold(options: { force?: boolean } = {}) {
    const activeUserId = user.value?.id ?? null
    if (!activeUserId) {
      household.value = null
      members.value = []
      splitDefaults.value = []
      invitations.value = []
      householdCachedForUserId.value = null
      lastFetchedAt.value = 0
      return
    }

    const { force = false } = options
    const cacheIsFresh = Date.now() - lastFetchedAt.value < HOUSEHOLD_CACHE_TTL_MS
    const isCurrentUserCache = householdCachedForUserId.value === activeUserId

    if (!force && isCurrentUserCache && cacheIsFresh) {
      return
    }

    if (fetchHouseholdPromise) {
      return fetchHouseholdPromise
    }

    fetchHouseholdPromise = (async () => {
      pending.value = true
      try {
        const data = await $fetch<{
          household: HouseholdResponse | null
          splitDefaults: SplitDefault[]
        }>('/api/household')

        household.value = data.household
        members.value = data.household?.members ?? []
        splitDefaults.value = data.splitDefaults ?? []

        householdCachedForUserId.value = activeUserId
        lastFetchedAt.value = Date.now()

        if (isOwner.value) {
          await fetchInvitations()
        } else {
          invitations.value = []
        }
      } catch (error: any) {
        toast.add({
          title: error?.data?.statusMessage ?? 'Failed to load household',
          color: 'error',
        })
      } finally {
        pending.value = false
      }
    })().finally(() => {
      fetchHouseholdPromise = null
    })

    return fetchHouseholdPromise
  }

  async function fetchInvitations() {
    try {
      const data = await $fetch<{ invitations: Invitation[] }>('/api/household/invitations')
      invitations.value = data.invitations ?? []
    } catch {
      invitations.value = []
    }
  }

  async function updateName(name: string) {
    const data = await $fetch<{ household: HouseholdResponse }>('/api/household', {
      method: 'PUT',
      body: { name },
    })
    household.value = data.household
    members.value = data.household.members
  }

  async function invitePartner(email: string): Promise<{ token: string, inviteUrl: string }> {
    const data = await $fetch<{
      invitation: {
        token: string
        inviteUrl: string
      }
    }>('/api/household/invite', {
      method: 'POST',
      body: { email },
    })

    await fetchInvitations()
    return data.invitation
  }

  async function revokeInvitation(id: string) {
    await $fetch(`/api/household/invitations/${id}`, {
      method: 'DELETE',
    })
    await fetchInvitations()
  }

  async function removeMember(userId: string) {
    await $fetch(`/api/household/members/${userId}`, {
      method: 'DELETE',
    })
    await fetchHousehold()
  }

  async function leaveHousehold() {
    await $fetch('/api/household/leave', {
      method: 'POST',
    })
    await fetchHousehold()
  }

  async function updateSplitDefaults(defaults: SplitDefaultInput) {
    const data = await $fetch<{ splitDefaults: SplitDefault[] }>('/api/household/splits', {
      method: 'PUT',
      body: defaults,
    })
    splitDefaults.value = data.splitDefaults
  }

  const isOwner = computed(() => user.value?.role === 'owner')
  const hasPartner = computed(() => members.value.length > 1)
  const partner = computed(() => members.value.find(member => member.id !== user.value?.id) ?? null)

  return {
    household,
    members,
    splitDefaults,
    invitations,
    pending,
    fetchHousehold,
    fetchInvitations,
    updateName,
    invitePartner,
    revokeInvitation,
    removeMember,
    leaveHousehold,
    updateSplitDefaults,
    isOwner,
    hasPartner,
    partner,
  }
}

export type {
  HouseholdMemberResponse,
  HouseholdResponse,
  SplitDefault,
  SplitDefaultInput,
}
