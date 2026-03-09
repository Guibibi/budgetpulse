import { eq } from 'drizzle-orm'
import { householdInvitations, households, users } from '../../../database/schema'
import { useDB } from '../../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const query = getQuery(event)
  const token = typeof query.token === 'string' ? query.token.trim() : ''

  if (!token) {
    throw createError({ statusCode: 400, statusMessage: 'token is required' })
  }

  const db = useDB()
  const row = await db
    .select({
      id: householdInvitations.id,
      email: householdInvitations.email,
      token: householdInvitations.token,
      status: householdInvitations.status,
      expiresAt: householdInvitations.expiresAt,
      householdId: householdInvitations.householdId,
      householdName: households.name,
      invitedByName: users.name,
    })
    .from(householdInvitations)
    .leftJoin(households, eq(households.id, householdInvitations.householdId))
    .leftJoin(users, eq(users.id, householdInvitations.invitedBy))
    .where(eq(householdInvitations.token, token))
    .get()

  if (!row) {
    throw createError({ statusCode: 404, statusMessage: 'Invitation not found' })
  }

  let status = row.status
  if (status === 'pending' && row.expiresAt < new Date().toISOString()) {
    status = 'expired'
    await db
      .update(householdInvitations)
      .set({ status: 'expired' })
      .where(eq(householdInvitations.id, row.id))
  }

  return {
    invitation: {
      id: row.id,
      email: row.email,
      token: row.token,
      status,
      expiresAt: row.expiresAt,
      householdId: row.householdId,
      householdName: row.householdName,
      invitedByName: row.invitedByName,
      canAccept: status === 'pending' && row.email.toLowerCase() === sessionUser.email.toLowerCase(),
    },
  }
})
