import { eq } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { accounts, households, users } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const dbUser = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      householdId: users.householdId,
      role: users.role,
    })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (!dbUser?.householdId) {
    throw createError({ statusCode: 400, statusMessage: 'User is not in a household' })
  }

  if (dbUser.role !== 'partner') {
    throw createError({ statusCode: 403, statusMessage: 'Only partners can leave a household' })
  }

  const now = new Date().toISOString()
  const newHouseholdId = nanoid()
  const newHouseholdName = `${dbUser.name}'s Budget`

  await db.insert(households).values({
    id: newHouseholdId,
    name: newHouseholdName,
    createdAt: now,
  })

  await db
    .update(users)
    .set({ householdId: newHouseholdId, role: 'owner' })
    .where(eq(users.id, dbUser.id))

  await db
    .update(accounts)
    .set({ visibility: 'private', householdId: null })
    .where(eq(accounts.userId, dbUser.id))

  await setUserSession(event, {
    user: {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      householdId: newHouseholdId,
      householdName: newHouseholdName,
      role: 'owner',
    },
  })

  return { success: true }
})
