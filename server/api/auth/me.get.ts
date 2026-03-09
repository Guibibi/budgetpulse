import { eq } from 'drizzle-orm'
import { households, users } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const db = useDB()

  const user = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      householdId: users.householdId,
      role: users.role,
      householdName: households.name,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(households, eq(households.id, users.householdId))
    .where(eq(users.id, session.user.id))
    .get()

  if (!user) {
    throw createError({ statusCode: 404, statusMessage: 'User not found' })
  }

  return {
    user: {
      ...user,
      householdId: user.householdId ?? null,
      householdName: user.householdName ?? null,
    },
  }
})
