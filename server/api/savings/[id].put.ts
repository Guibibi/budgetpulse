import { and, eq, or } from 'drizzle-orm'
import { savingsBuckets, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { dollarsToCents, normalizeDate, serializeSavingsBucket, type SavingsBucketStatus } from '../../utils/savings'

const VALID_STATUSES: SavingsBucketStatus[] = ['active', 'paused', 'completed']

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Bucket id is required' })
  }

  const body = await readBody(event)
  const {
    name,
    icon,
    color,
    targetAmount,
    monthlyContribution,
    targetDate,
    priority,
    status,
    isHousehold,
  } = body ?? {}

  if (name != null && (typeof name !== 'string' || !name.trim())) {
    throw createError({ statusCode: 400, statusMessage: 'name must be a non-empty string' })
  }

  if (targetAmount != null && (typeof targetAmount !== 'number' || !Number.isFinite(targetAmount) || targetAmount <= 0)) {
    throw createError({ statusCode: 400, statusMessage: 'targetAmount must be a positive number' })
  }

  if (monthlyContribution != null && (typeof monthlyContribution !== 'number' || !Number.isFinite(monthlyContribution) || monthlyContribution < 0)) {
    throw createError({ statusCode: 400, statusMessage: 'monthlyContribution must be 0 or greater' })
  }

  if (priority != null && (typeof priority !== 'number' || !Number.isFinite(priority) || priority < 1)) {
    throw createError({ statusCode: 400, statusMessage: 'priority must be a positive number' })
  }

  if (status != null && (!VALID_STATUSES.includes(status))) {
    throw createError({ statusCode: 400, statusMessage: 'status must be active, paused, or completed' })
  }

  let normalizedTargetDate: string | null | undefined = undefined
  if (targetDate !== undefined) {
    if (targetDate === null || targetDate === '') {
      normalizedTargetDate = null
    } else if (typeof targetDate === 'string') {
      normalizedTargetDate = normalizeDate(targetDate)
      if (!normalizedTargetDate) {
        throw createError({ statusCode: 400, statusMessage: 'targetDate must be a valid date string' })
      }
    } else {
      throw createError({ statusCode: 400, statusMessage: 'targetDate must be a valid date string' })
    }
  }

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const existing = await db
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

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Savings bucket not found' })
  }

  const nextTargetAmount = targetAmount != null
    ? dollarsToCents(targetAmount)
    : existing.targetAmount

  let nextStatus: SavingsBucketStatus = status ?? existing.status
  const nowIso = new Date().toISOString()

  if (existing.currentAmount >= nextTargetAmount) {
    nextStatus = 'completed'
  }

  const completedAt = nextStatus === 'completed'
    ? (existing.completedAt ?? nowIso)
    : null

  let nextHouseholdId: string | null | undefined
  if (isHousehold !== undefined) {
    if (typeof isHousehold !== 'boolean') {
      throw createError({ statusCode: 400, statusMessage: 'isHousehold must be a boolean' })
    }

    if (isHousehold && !dbUser?.householdId) {
      throw createError({ statusCode: 400, statusMessage: 'Join a household before sharing savings buckets' })
    }

    nextHouseholdId = isHousehold ? (dbUser?.householdId ?? null) : null
  }

  const updated = await db
    .update(savingsBuckets)
    .set({
      name: name != null ? name.trim() : undefined,
      icon: icon !== undefined
        ? (typeof icon === 'string' && icon.trim() ? icon.trim() : null)
        : undefined,
      color: color !== undefined
        ? (typeof color === 'string' && color.trim() ? color.trim() : null)
        : undefined,
      targetAmount: targetAmount != null ? nextTargetAmount : undefined,
      monthlyContribution: monthlyContribution != null ? dollarsToCents(monthlyContribution) : undefined,
      targetDate: normalizedTargetDate,
      priority: priority != null ? Math.max(1, Math.trunc(priority)) : undefined,
      status: nextStatus,
      completedAt,
      householdId: nextHouseholdId,
    })
    .where(eq(savingsBuckets.id, id))
    .returning()
    .get()
  if (!updated) {
    throw createError({ statusCode: 404, statusMessage: 'Savings bucket not found' })
  }

  return serializeSavingsBucket(updated)
})
