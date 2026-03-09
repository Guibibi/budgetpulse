import { eq } from 'drizzle-orm'
import { households, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { getHouseholdWithMembers, requireHouseholdOwner, serializeHousehold } from '../../utils/household'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)
  const { name } = body ?? {}

  if (typeof name !== 'string' || !name.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'name is required' })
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

  await db
    .update(households)
    .set({ name: name.trim() })
    .where(eq(households.id, dbUser.householdId))

  const { household, members } = await getHouseholdWithMembers(db, dbUser.householdId)

  if (sessionUser.householdId === dbUser.householdId) {
    await setUserSession(event, {
      user: {
        ...sessionUser,
        householdName: household.name,
      },
    })
  }

  return {
    household: serializeHousehold(household, members),
  }
})
