import { and, eq } from 'drizzle-orm'
import { lmAccountExtras, lmAccountsCache } from '../../database/schema'
import { useDB } from '../../utils/db'

function normalizeInterestRate(value: unknown): number | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return undefined
  }

  if (value > 1) {
    if (value > 100) return undefined
    return value / 100
  }

  return value
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)

  const lmAccountId = typeof body?.lmAccountId === 'number' ? Math.trunc(body.lmAccountId) : Number.NaN
  if (!Number.isInteger(lmAccountId) || lmAccountId <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'lmAccountId must be a positive integer' })
  }

  const normalizedRate = normalizeInterestRate(body?.interestRate)
  if (body?.interestRate !== undefined && normalizedRate === undefined) {
    throw createError({
      statusCode: 400,
      statusMessage: 'interestRate must be a decimal APR between 0 and 1, or a percent between 0 and 100',
    })
  }

  const db = useDB()
  const account = await db
    .select({
      lmAccountId: lmAccountsCache.lmAccountId,
      type: lmAccountsCache.type,
    })
    .from(lmAccountsCache)
    .where(
      and(
        eq(lmAccountsCache.userId, sessionUser.id),
        eq(lmAccountsCache.lmAccountId, lmAccountId),
      ),
    )
    .get()

  if (!account) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found in Lunch Money cache' })
  }

  if (account.type !== 'credit') {
    throw createError({ statusCode: 400, statusMessage: 'APR can only be set for credit accounts' })
  }

  const now = new Date().toISOString()
  const existing = await db
    .select({ peakBalance: lmAccountExtras.peakBalance })
    .from(lmAccountExtras)
    .where(
      and(
        eq(lmAccountExtras.userId, sessionUser.id),
        eq(lmAccountExtras.lmAccountId, lmAccountId),
      ),
    )
    .get()

  await db
    .insert(lmAccountExtras)
    .values({
      lmAccountId,
      userId: sessionUser.id,
      interestRate: normalizedRate ?? null,
      peakBalance: existing?.peakBalance ?? null,
      lastUpdated: now,
    })
    .onConflictDoUpdate({
      target: [lmAccountExtras.userId, lmAccountExtras.lmAccountId],
      set: {
        interestRate: normalizedRate ?? null,
        lastUpdated: now,
      },
    })

  return { success: true }
})
