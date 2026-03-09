import { and, asc, eq } from 'drizzle-orm'
import { savingsBuckets } from '../../database/schema'
import { useDB } from '../../utils/db'
import { serializeSavingsBucket } from '../../utils/savings'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const buckets = await db
    .select()
    .from(savingsBuckets)
    .where(and(eq(savingsBuckets.userId, sessionUser.id)))
    .orderBy(asc(savingsBuckets.priority), asc(savingsBuckets.createdAt))

  return buckets.map(serializeSavingsBucket)
})
