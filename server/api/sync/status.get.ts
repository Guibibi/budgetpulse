import { eq } from 'drizzle-orm'
import { simplefinConnections } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const db = useDB()

  const connection = await db
    .select()
    .from(simplefinConnections)
    .where(eq(simplefinConnections.userId, sessionUser.id))
    .get()

  if (!connection) {
    return { connected: false }
  }

  return {
    connected: true,
    lastSyncedAt: connection.lastSyncedAt ?? null,
    syncStatus: connection.syncStatus,
    errorMessage: connection.errorMessage ?? null,
  }
})
