import { eq } from 'drizzle-orm'
import { simplefinConnections } from '../../database/schema'
import { useDB } from '../../utils/db'
import { encrypt } from '../../utils/crypto'
import { SimpleFinClient } from '../../utils/simplefin'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const body = await readBody(event)
  const { setupToken } = body ?? {}

  if (!setupToken || typeof setupToken !== 'string' || setupToken.trim() === '') {
    throw createError({ statusCode: 400, statusMessage: 'setupToken is required' })
  }

  let accessUrl: string
  try {
    accessUrl = await SimpleFinClient.claimToken(setupToken.trim())
  }
  catch (err) {
    throw createError({ statusCode: 422, statusMessage: String(err instanceof Error ? err.message : err) })
  }

  const encryptedUrl = encrypt(accessUrl)
  const db = useDB()

  const existing = await db
    .select()
    .from(simplefinConnections)
    .where(eq(simplefinConnections.userId, sessionUser.id))
    .get()

  if (existing) {
    await db
      .update(simplefinConnections)
      .set({
        accessUrl: encryptedUrl,
        syncStatus: 'idle',
        errorMessage: null,
        lastSyncedAt: null,
      })
      .where(eq(simplefinConnections.userId, sessionUser.id))
  }
  else {
    await db.insert(simplefinConnections).values({
      id: crypto.randomUUID(),
      userId: sessionUser.id,
      accessUrl: encryptedUrl,
      syncStatus: 'idle',
      errorMessage: null,
      lastSyncedAt: null,
      createdAt: new Date().toISOString(),
    })
  }

  return { success: true, status: 'connected' }
})
