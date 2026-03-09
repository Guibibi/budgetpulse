import { and, eq } from 'drizzle-orm'
import { householdInvitations, users } from '../../../database/schema'
import { useDB } from '../../../utils/db'
import { requireHouseholdOwner } from '../../../utils/household'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const invitationId = getRouterParam(event, 'id')

  if (!invitationId) {
    throw createError({ statusCode: 400, statusMessage: 'Invitation id is required' })
  }

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (!dbUser?.householdId) {
    throw createError({ statusCode: 400, statusMessage: 'User does not belong to a household' })
  }

  await requireHouseholdOwner(db, sessionUser.id, dbUser.householdId)

  const invitation = await db
    .select({ id: householdInvitations.id })
    .from(householdInvitations)
    .where(
      and(
        eq(householdInvitations.id, invitationId),
        eq(householdInvitations.householdId, dbUser.householdId),
      ),
    )
    .get()

  if (!invitation) {
    throw createError({ statusCode: 404, statusMessage: 'Invitation not found' })
  }

  await db
    .update(householdInvitations)
    .set({ status: 'revoked' })
    .where(eq(householdInvitations.id, invitationId))

  return { success: true }
})
