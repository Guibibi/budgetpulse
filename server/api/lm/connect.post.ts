import { nanoid } from 'nanoid'
import { lmConnections } from '../../database/schema'
import { useDB } from '../../utils/db'
import { encrypt } from '../../utils/crypto'
import { refreshLMCache } from '../../utils/lm-cache'
import { LunchMoneyAPIError, LunchMoneyClient } from '../../utils/lunchmoney'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)
  const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : ''

  if (!apiKey) {
    throw createError({ statusCode: 400, statusMessage: 'apiKey is required' })
  }

  const config = useRuntimeConfig()
  const client = new LunchMoneyClient(apiKey, {
    baseUrl: config.lunchMoneyApiBase,
  })

  let lmUser
  try {
    lmUser = await client.getUser()
  } catch (error: unknown) {
    if (error instanceof LunchMoneyAPIError && error.statusCode === 401) {
      throw createError({ statusCode: 401, statusMessage: 'Invalid Lunch Money API key' })
    }

    const message = error instanceof Error ? error.message : 'Failed to validate Lunch Money API key'
    throw createError({ statusCode: 502, statusMessage: message })
  }

  const db = useDB()
  const now = new Date().toISOString()

  await db
    .insert(lmConnections)
    .values({
      id: nanoid(),
      userId: sessionUser.id,
      apiKeyEncrypted: encrypt(apiKey),
      lmUserName: lmUser.name,
      lmUserEmail: lmUser.email,
      lastSyncedAt: null,
      syncStatus: 'idle',
      errorMessage: null,
      createdAt: now,
    })
    .onConflictDoUpdate({
      target: lmConnections.userId,
      set: {
        apiKeyEncrypted: encrypt(apiKey),
        lmUserName: lmUser.name,
        lmUserEmail: lmUser.email,
        syncStatus: 'idle',
        errorMessage: null,
      },
    })

  const refresh = await refreshLMCache(db, sessionUser.id, { force: true })

  return {
    success: true,
    user: {
      name: lmUser.name,
      email: lmUser.email,
    },
    refresh,
  }
})
