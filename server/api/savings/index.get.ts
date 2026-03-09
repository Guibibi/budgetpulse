import { asc, eq, or } from 'drizzle-orm'
import { savingsBuckets, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { serializeSavingsBucket } from '../../utils/savings'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const buckets = await db
    .select()
    .from(savingsBuckets)
    .where(
      dbUser?.householdId
        ? or(
            eq(savingsBuckets.userId, sessionUser.id),
            eq(savingsBuckets.householdId, dbUser.householdId),
          )
        : eq(savingsBuckets.userId, sessionUser.id),
    )
    .orderBy(asc(savingsBuckets.priority), asc(savingsBuckets.createdAt))

  return buckets.map(serializeSavingsBucket)
})
