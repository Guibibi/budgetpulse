import { and, eq, lt } from 'drizzle-orm'
import { householdInvitations, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { requireHouseholdOwner } from '../../utils/household'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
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

  const nowIso = new Date().toISOString()
  await db
    .update(householdInvitations)
    .set({ status: 'expired' })
    .where(
      and(
        eq(householdInvitations.householdId, dbUser.householdId),
        eq(householdInvitations.status, 'pending'),
        lt(householdInvitations.expiresAt, nowIso),
      ),
    )

  const invitations = await db
    .select()
    .from(householdInvitations)
    .where(
      and(
        eq(householdInvitations.householdId, dbUser.householdId),
        eq(householdInvitations.status, 'pending'),
      ),
    )

  return {
    invitations: invitations.map(invitation => ({
      ...invitation,
      inviteUrl: `/join?token=${encodeURIComponent(invitation.token)}`,
    })),
  }
})
