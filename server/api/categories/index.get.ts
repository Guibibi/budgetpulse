import { eq, or, isNull } from 'drizzle-orm'
import { categories, users } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const db = useDB()

  // Fetch the user's householdId
  const user = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, session.user.id))
    .get()

  const conditions = [eq(categories.userId, session.user.id)]
  if (user?.householdId) {
    conditions.push(eq(categories.householdId, user.householdId))
  }

  const rows = await db
    .select()
    .from(categories)
    .where(or(...conditions))

  return rows.map(category => ({
    ...category,
    isHousehold: category.householdId != null,
  }))
})
