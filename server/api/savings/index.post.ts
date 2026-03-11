import { and, eq, max } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { savingsBuckets, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { dollarsToCents, normalizeDate, serializeSavingsBucket } from '../../utils/savings'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)
  const {
    name,
    icon,
    color,
    targetAmount,
    monthlyContribution,
    targetDate,
    priority,
    isHousehold,
  } = body ?? {}

  if (!name || typeof name !== 'string' || !name.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'name is required' })
  }

  if (typeof targetAmount !== 'number' || !Number.isFinite(targetAmount) || targetAmount <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'targetAmount must be a positive number' })
  }

  if (monthlyContribution != null && (typeof monthlyContribution !== 'number' || !Number.isFinite(monthlyContribution) || monthlyContribution < 0)) {
    throw createError({ statusCode: 400, statusMessage: 'monthlyContribution must be 0 or greater' })
  }

  let normalizedTargetDate: string | null | undefined = undefined
  if (targetDate != null) {
    if (typeof targetDate !== 'string') {
      throw createError({ statusCode: 400, statusMessage: 'targetDate must be a valid date string' })
    }

    normalizedTargetDate = normalizeDate(targetDate)
    if (!normalizedTargetDate) {
      throw createError({ statusCode: 400, statusMessage: 'targetDate must be a valid date string' })
    }
  }

  if (priority != null && (typeof priority !== 'number' || !Number.isFinite(priority) || priority < 1)) {
    throw createError({ statusCode: 400, statusMessage: 'priority must be a positive number' })
  }

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (isHousehold === true && !dbUser?.householdId) {
    throw createError({ statusCode: 400, statusMessage: 'Join a household before creating shared savings buckets' })
  }

  const maxPriorityRow = await db
    .select({ maxPriority: max(savingsBuckets.priority) })
    .from(savingsBuckets)
    .where(
      isHousehold === true
        ? and(
            eq(savingsBuckets.householdId, dbUser?.householdId ?? ''),
          )
        : eq(savingsBuckets.userId, sessionUser.id),
    )
    .get()

  const nextPriority =
    priority != null
      ? Math.max(1, Math.trunc(priority))
      : (maxPriorityRow?.maxPriority ?? 0) + 1

  const created = await db
    .insert(savingsBuckets)
    .values({
      id: nanoid(),
      userId: sessionUser.id,
      householdId: isHousehold === true ? (dbUser?.householdId ?? null) : null,
      name: name.trim(),
      icon: typeof icon === 'string' && icon.trim() ? icon.trim() : null,
      color: typeof color === 'string' && color.trim() ? color.trim() : null,
      targetAmount: dollarsToCents(targetAmount),
      currentAmount: 0,
      monthlyContribution: monthlyContribution != null ? dollarsToCents(monthlyContribution) : 0,
      targetDate: normalizedTargetDate,
      priority: nextPriority,
      status: 'active',
      createdAt: new Date().toISOString(),
      completedAt: null,
    })
    .returning()
    .get()
  if (!created) {
    throw createError({ statusCode: 500, statusMessage: 'Failed to create savings bucket' })
  }

  return serializeSavingsBucket(created)
})
