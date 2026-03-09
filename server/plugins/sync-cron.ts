import { ne } from 'drizzle-orm'
import { useDB } from '../utils/db'
import { simplefinConnections } from '../database/schema'
import { syncUser } from '../utils/sync-engine'

export default defineNitroPlugin((_nitroApp) => {
  const INTERVAL_MS = 24 * 60 * 60 * 1000 // 24 hours
  const WARMUP_MS = 5 * 60 * 1000 // 5 minutes

  // Wait for server to warm up before first sync
  setTimeout(async () => {
    await runAutoSync()
    setInterval(runAutoSync, INTERVAL_MS)
  }, WARMUP_MS)

  async function runAutoSync() {
    console.log('[sync-cron] Starting auto-sync for all users...')

    let connections: Array<{ id: string, userId: string }>
    try {
      const db = useDB()
      connections = await db
        .select({ id: simplefinConnections.id, userId: simplefinConnections.userId })
        .from(simplefinConnections)
        .where(ne(simplefinConnections.syncStatus, 'error'))
    }
    catch (err) {
      console.error('[sync-cron] Failed to load connections:', err)
      return
    }

    console.log(`[sync-cron] Found ${connections.length} connection(s) to sync`)

    for (const conn of connections) {
      try {
        const result = await syncUser(conn.userId)
        console.log(
          `[sync-cron] User ${conn.userId} synced:`,
          `synced=${result.synced}`,
          `updated=${result.updated}`,
          `skipped=${result.skipped}`,
          `categorized=${result.categorized}`,
        )
      }
      catch (err) {
        console.error(`[sync-cron] Failed to sync user ${conn.userId}:`, err)
      }
    }

    console.log('[sync-cron] Auto-sync complete.')
  }
})
