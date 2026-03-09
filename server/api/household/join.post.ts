import { eq } from 'drizzle-orm'
import { householdInvitations, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { getHouseholdWithMembers, serializeHousehold } from '../../utils/household'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)
  const { token } = body ?? {}

  if (typeof token !== 'string' || !token.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'token is required' })
  }

  const db = useDB()
  const invitation = await db
    .select()
    .from(householdInvitations)
    .where(eq(householdInvitations.token, token.trim()))
    .get()

  if (!invitation) {
    throw createError({ statusCode: 404, statusMessage: 'Invitation not found' })
  }

  if (invitation.status !== 'pending') {
    throw createError({ statusCode: 400, statusMessage: 'Invitation is no longer pending' })
  }

  if (invitation.expiresAt < new Date().toISOString()) {
    await db
      .update(householdInvitations)
      .set({ status: 'expired' })
      .where(eq(householdInvitations.id, invitation.id))

    throw createError({ statusCode: 400, statusMessage: 'Invitation has expired' })
  }

  const currentUser = await db
    .select()
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (!currentUser) {
    throw createError({ statusCode: 404, statusMessage: 'User not found' })
  }

  if (currentUser.email.toLowerCase() !== invitation.email.toLowerCase()) {
    throw createError({ statusCode: 403, statusMessage: 'Invitation email does not match your account' })
  }

  if (currentUser.householdId === invitation.householdId) {
    throw createError({ statusCode: 409, statusMessage: 'You are already in this household' })
  }

  if (currentUser.householdId && currentUser.householdId !== invitation.householdId) {
    if (currentUser.role !== 'owner') {
      throw createError({ statusCode: 409, statusMessage: 'Leave your current household before joining another one' })
    }

    const currentHouseholdMembers = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.householdId, currentUser.householdId))

    if (currentHouseholdMembers.length > 1) {
      throw createError({ statusCode: 409, statusMessage: 'Leave your current household before joining another one' })
    }
  }

  const memberCount = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.householdId, invitation.householdId))

  if (memberCount.length >= 2) {
    throw createError({ statusCode: 409, statusMessage: 'This household is already full' })
  }

  await db
    .update(users)
    .set({ householdId: invitation.householdId, role: 'partner' })
    .where(eq(users.id, currentUser.id))

  await db
    .update(householdInvitations)
    .set({ status: 'accepted' })
    .where(eq(householdInvitations.id, invitation.id))

  const { household, members } = await getHouseholdWithMembers(db, invitation.householdId)
  const serialized = serializeHousehold(household, members)

  await setUserSession(event, {
    user: {
      id: currentUser.id,
      name: currentUser.name,
      email: currentUser.email,
      householdId: household.id,
      householdName: household.name,
      role: 'partner',
    },
  })

  return {
    household: serialized,
  }
})
