import { eq } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { accounts, households, users } from '../../../database/schema'
import { useDB } from '../../../utils/db'
import { requireHouseholdOwner } from '../../../utils/household'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const targetUserId = getRouterParam(event, 'userId')

  if (!targetUserId) {
    throw createError({ statusCode: 400, statusMessage: 'Member userId is required' })
  }

  const db = useDB()
  const owner = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (!owner?.householdId) {
    throw createError({ statusCode: 400, statusMessage: 'User is not in a household' })
  }

  await requireHouseholdOwner(db, sessionUser.id, owner.householdId)

  if (targetUserId === sessionUser.id) {
    throw createError({ statusCode: 400, statusMessage: 'Use leave household to remove yourself' })
  }

  const target = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      householdId: users.householdId,
    })
    .from(users)
    .where(eq(users.id, targetUserId))
    .get()

  if (!target || target.householdId !== owner.householdId) {
    throw createError({ statusCode: 404, statusMessage: 'Member not found in this household' })
  }

  if (target.role !== 'partner') {
    throw createError({ statusCode: 400, statusMessage: 'Only partner members can be removed' })
  }

  const now = new Date().toISOString()
  const newHouseholdId = nanoid()
  const newHouseholdName = `${target.name}'s Budget`

  await db.insert(households).values({
    id: newHouseholdId,
    name: newHouseholdName,
    createdAt: now,
  })

  await db
    .update(users)
    .set({ householdId: newHouseholdId, role: 'owner' })
    .where(eq(users.id, target.id))

  await db
    .update(accounts)
    .set({ visibility: 'private', householdId: null })
    .where(eq(accounts.userId, target.id))

  return { success: true }
})
