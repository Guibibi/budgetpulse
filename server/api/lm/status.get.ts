import { eq, sql } from 'drizzle-orm'
import { lmAccountsCache, lmConnections } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const connection = await db
    .select()
    .from(lmConnections)
    .where(eq(lmConnections.userId, sessionUser.id))
    .get()

  if (!connection) {
    return {
      connected: false,
      syncStatus: 'idle' as const,
    }
  }

  const accountCountResult = await db
    .select({ count: sql<number>`count(*)` })
    .from(lmAccountsCache)
    .where(eq(lmAccountsCache.userId, sessionUser.id))

  return {
    connected: true,
    lmUser: connection.lmUserName || connection.lmUserEmail
      ? {
          name: connection.lmUserName,
          email: connection.lmUserEmail,
        }
      : undefined,
    lastSyncedAt: connection.lastSyncedAt,
    syncStatus: connection.syncStatus,
    errorMessage: connection.errorMessage,
    accountCount: Number(accountCountResult[0]?.count ?? 0),
  }
})
