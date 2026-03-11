import { and, eq, lt } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { householdInvitations, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { requireHouseholdOwner } from '../../utils/household'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_MEMBERS = 2

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)
  const { email } = body ?? {}

  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
    throw createError({ statusCode: 400, statusMessage: 'Valid email is required' })
  }

  const normalizedEmail = email.trim().toLowerCase()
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

  const members = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.householdId, dbUser.householdId))

  if (members.some(member => member.email.toLowerCase() === normalizedEmail)) {
    throw createError({ statusCode: 409, statusMessage: 'That email is already a household member' })
  }

  if (members.length >= MAX_MEMBERS) {
    throw createError({ statusCode: 409, statusMessage: 'Household already has the maximum number of members' })
  }

  const now = new Date()
  const nowIso = now.toISOString()

  // Expire pending invitations that are no longer valid.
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

  const existingPending = await db
    .select({ id: householdInvitations.id })
    .from(householdInvitations)
    .where(
      and(
        eq(householdInvitations.householdId, dbUser.householdId),
        eq(householdInvitations.email, normalizedEmail),
        eq(householdInvitations.status, 'pending'),
      ),
    )
    .get()

  if (existingPending) {
    throw createError({ statusCode: 409, statusMessage: 'A pending invitation already exists for that email' })
  }

  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString()
  const token = nanoid(32)

  const invitation = await db
    .insert(householdInvitations)
    .values({
      id: nanoid(),
      householdId: dbUser.householdId,
      invitedBy: sessionUser.id,
      email: normalizedEmail,
      token,
      status: 'pending',
      expiresAt,
      createdAt: nowIso,
    })
    .returning()
    .get()
  if (!invitation) {
    throw createError({ statusCode: 500, statusMessage: 'Failed to create invitation' })
  }

  return {
    invitation: {
      id: invitation.id,
      email: invitation.email,
      token: invitation.token,
      expiresAt: invitation.expiresAt,
      inviteUrl: `/join?token=${encodeURIComponent(invitation.token)}`,
    },
  }
})
