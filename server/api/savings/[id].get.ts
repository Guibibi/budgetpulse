import { and, eq } from 'drizzle-orm'
import { savingsBuckets } from '../../database/schema'
import { useDB } from '../../utils/db'
import { serializeSavingsBucket } from '../../utils/savings'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Bucket id is required' })
  }

  const db = useDB()
  const bucket = await db
    .select()
    .from(savingsBuckets)
    .where(
      and(
        eq(savingsBuckets.id, id),
        eq(savingsBuckets.userId, sessionUser.id),
      ),
    )
    .get()

  if (!bucket) {
    throw createError({ statusCode: 404, statusMessage: 'Savings bucket not found' })
  }

  return serializeSavingsBucket(bucket)
})
