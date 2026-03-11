import { eq } from 'drizzle-orm'
import { useDB } from '../../utils/db'
import { simplefinConnections } from '../../database/schema'
import { syncUser } from '../../utils/sync-engine'
import { SimpleFinQuotaExceededError } from '../../utils/simplefin-quota'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const userId = user.id
  const db = useDB()

  // Verify the user has a SimpleFIN connection
  const connection = await db
    .select()
    .from(simplefinConnections)
    .where(eq(simplefinConnections.userId, userId))
    .limit(1)
    .get()

  if (!connection) {
    throw createError({ statusCode: 404, message: 'No SimpleFIN connection found' })
  }

  // Mark as syncing
  await db
    .update(simplefinConnections)
    .set({ syncStatus: 'syncing' })
    .where(eq(simplefinConnections.id, connection.id))

  try {
    const result = await syncUser(userId)
    return result
  }
  catch (err) {
    if (err instanceof SimpleFinQuotaExceededError) {
      throw createError({
        statusCode: 429,
        message: err.message,
        data: { retryAt: err.retryAt.toISOString() },
      })
    }
    const message = err instanceof Error ? err.message : String(err)
    throw createError({ statusCode: 500, message })
  }
})
