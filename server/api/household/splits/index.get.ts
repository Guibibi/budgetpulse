import { eq } from 'drizzle-orm'
import { categories, householdSplitDefaults, users } from '../../../database/schema'
import { useDB } from '../../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (!dbUser?.householdId) {
    return { splitDefaults: [] }
  }

  const defaults = await db
    .select({
      id: householdSplitDefaults.id,
      categoryId: householdSplitDefaults.categoryId,
      categoryName: categories.name,
      splitType: householdSplitDefaults.splitType,
      customPercentage: householdSplitDefaults.customPercentage,
    })
    .from(householdSplitDefaults)
    .leftJoin(categories, eq(categories.id, householdSplitDefaults.categoryId))
    .where(eq(householdSplitDefaults.householdId, dbUser.householdId))

  return { splitDefaults: defaults }
})
