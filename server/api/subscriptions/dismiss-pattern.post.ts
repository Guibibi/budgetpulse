import { and, eq } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { dismissedPatterns } from '../../database/schema'
import { useDB } from '../../utils/db'
import { normalizeMerchantName } from '../../utils/subscriptions'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)

  const merchantName = body?.merchantName
  if (typeof merchantName !== 'string' || !merchantName.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'merchantName is required' })
  }

  const normalized = normalizeMerchantName(merchantName)
  if (!normalized) {
    throw createError({ statusCode: 400, statusMessage: 'merchantName is required' })
  }

  const db = useDB()

  const existing = await db
    .select({
      id: dismissedPatterns.id,
      merchantName: dismissedPatterns.merchantName,
      createdAt: dismissedPatterns.createdAt,
    })
    .from(dismissedPatterns)
    .where(
      and(
        eq(dismissedPatterns.userId, sessionUser.id),
        eq(dismissedPatterns.merchantName, normalized),
      ),
    )
    .get()

  if (existing) {
    return { dismissed: existing }
  }

  const [created] = await db
    .insert(dismissedPatterns)
    .values({
      id: nanoid(),
      userId: sessionUser.id,
      merchantName: normalized,
      createdAt: new Date().toISOString(),
    })
    .returning({
      id: dismissedPatterns.id,
      merchantName: dismissedPatterns.merchantName,
      createdAt: dismissedPatterns.createdAt,
    })

  return { dismissed: created }
})
