import { eq } from 'drizzle-orm'
import { categories, householdSplitDefaults, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { getHouseholdWithMembers, serializeHousehold } from '../../utils/household'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (!dbUser?.householdId) {
    return { household: null, splitDefaults: [] }
  }

  const { household, members } = await getHouseholdWithMembers(db, dbUser.householdId)

  const defaults = await db
    .select({
      categoryId: householdSplitDefaults.categoryId,
      categoryName: categories.name,
      splitType: householdSplitDefaults.splitType,
      customPercentage: householdSplitDefaults.customPercentage,
    })
    .from(householdSplitDefaults)
    .leftJoin(categories, eq(categories.id, householdSplitDefaults.categoryId))
    .where(eq(householdSplitDefaults.householdId, dbUser.householdId))

  return {
    household: serializeHousehold(household, members),
    splitDefaults: defaults,
  }
})
