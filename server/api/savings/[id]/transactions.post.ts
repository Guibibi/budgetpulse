import { and, eq, or } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { savingsBuckets, savingsTransactions, users } from '../../../database/schema'
import { useDB } from '../../../utils/db'
import {
  calculateBucketProgress,
  dollarsToCents,
  normalizeDate,
  serializeSavingsTransaction,
} from '../../../utils/savings'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Bucket id is required' })
  }

  const body = await readBody(event)
  const { amount, note, date } = body ?? {}

  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount === 0) {
    throw createError({ statusCode: 400, statusMessage: 'amount must be a non-zero number' })
  }

  if (note != null && typeof note !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'note must be a string' })
  }

  let normalizedDate = new Date().toISOString().slice(0, 10)
  if (date != null) {
    if (typeof date !== 'string') {
      throw createError({ statusCode: 400, statusMessage: 'date must be a valid date string' })
    }

    const parsedDate = normalizeDate(date)
    if (!parsedDate) {
      throw createError({ statusCode: 400, statusMessage: 'date must be a valid date string' })
    }
    normalizedDate = parsedDate
  }

  const db = useDB()
  const amountCents = dollarsToCents(amount)
  const nowIso = new Date().toISOString()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const result = db.transaction((tx) => {
    const bucket = tx
      .select()
      .from(savingsBuckets)
      .where(
        and(
          eq(savingsBuckets.id, id),
          dbUser?.householdId
            ? or(
                eq(savingsBuckets.userId, sessionUser.id),
                eq(savingsBuckets.householdId, dbUser.householdId),
              )
            : eq(savingsBuckets.userId, sessionUser.id),
        ),
      )
      .get()

    if (!bucket) {
      throw createError({ statusCode: 404, statusMessage: 'Savings bucket not found' })
    }

    if (amountCents < 0 && Math.abs(amountCents) > bucket.currentAmount) {
      throw createError({ statusCode: 400, statusMessage: 'Withdrawal exceeds current bucket balance' })
    }

    const nextCurrentAmount = bucket.currentAmount + amountCents

    let nextStatus = bucket.status
    let nextCompletedAt = bucket.completedAt

    if (nextCurrentAmount >= bucket.targetAmount) {
      nextStatus = 'completed'
      nextCompletedAt = bucket.completedAt ?? nowIso
    } else if (bucket.status === 'completed' && amountCents < 0) {
      nextStatus = 'active'
      nextCompletedAt = null
    }

    const transaction = tx
      .insert(savingsTransactions)
      .values({
        id: nanoid(),
        bucketId: id,
        amount: amountCents,
        note: typeof note === 'string' && note.trim() ? note.trim() : null,
        date: normalizedDate,
        createdAt: nowIso,
      })
      .returning()
      .get()

    const updatedBucket = tx
      .update(savingsBuckets)
      .set({
        currentAmount: nextCurrentAmount,
        status: nextStatus,
        completedAt: nextCompletedAt,
      })
      .where(eq(savingsBuckets.id, id))
      .returning()
      .get()

    return {
      transaction,
      bucket: {
        id: updatedBucket.id,
        currentAmount: updatedBucket.currentAmount / 100,
        targetAmount: updatedBucket.targetAmount / 100,
        progress: calculateBucketProgress(updatedBucket.currentAmount, updatedBucket.targetAmount),
        status: updatedBucket.status,
      },
    }
  })

  return {
    transaction: serializeSavingsTransaction(result.transaction),
    bucket: result.bucket,
  }
})
