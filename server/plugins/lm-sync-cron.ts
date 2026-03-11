import { ne } from 'drizzle-orm'
import { lmConnections } from '../database/schema'
import { useDB } from '../utils/db'
import { refreshLMCache } from '../utils/lm-cache'

const WARMUP_MS = 2 * 60 * 1000
const INTERVAL_MS = 6 * 60 * 60 * 1000

export default defineNitroPlugin(() => {
  setTimeout(async () => {
    await runBackgroundRefresh()
    setInterval(runBackgroundRefresh, INTERVAL_MS)
  }, WARMUP_MS)
})

async function runBackgroundRefresh() {
  const db = useDB()

  const connections = await db
    .select({ userId: lmConnections.userId })
    .from(lmConnections)
    .where(ne(lmConnections.syncStatus, 'syncing'))

  if (connections.length === 0) {
    return
  }

  console.log(`[lm-sync] Refreshing cache for ${connections.length} user(s)`)

  for (const connection of connections) {
    try {
      const result = await refreshLMCache(db, connection.userId)
      const status = result.errors.length === 0 ? 'ok' : 'partial'
      console.log(
        `[lm-sync] user=${connection.userId} status=${status} accounts=${result.accountsRefreshed} recurring=${result.recurringRefreshed} categories=${result.categoriesRefreshed}`,
      )

      if (result.errors.length > 0) {
        console.warn(`[lm-sync] user=${connection.userId} errors: ${result.errors.join(' | ')}`)
      }
    } catch (error) {
      console.error(`[lm-sync] user=${connection.userId} failed`, error)
    }
  }
}
