import { eq } from 'drizzle-orm'
import {
  lmAccountExtras,
  lmAccountsCache,
  lmCategoriesCache,
  lmConnections,
  lmRecurringCache,
} from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  db.transaction((tx) => {
    tx.delete(lmAccountExtras).where(eq(lmAccountExtras.userId, sessionUser.id)).run()
    tx.delete(lmAccountsCache).where(eq(lmAccountsCache.userId, sessionUser.id)).run()
    tx.delete(lmRecurringCache).where(eq(lmRecurringCache.userId, sessionUser.id)).run()
    tx.delete(lmCategoriesCache).where(eq(lmCategoriesCache.userId, sessionUser.id)).run()
    tx.delete(lmConnections).where(eq(lmConnections.userId, sessionUser.id)).run()
  })

  return { success: true }
})
