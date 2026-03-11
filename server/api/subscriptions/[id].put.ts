import { and, eq, or } from 'drizzle-orm'
import {
  accounts,
  categories,
  subscriptions,
  users,
  type Subscription,
} from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  calculateAnnualCost,
  normalizeIsoDate,
  serializeSubscription,
  subscriptionDollarsToCents,
  type SubscriptionFrequency,
  type SubscriptionStatus,
} from '../../utils/subscriptions'
import { canAccessAccount } from '../../utils/household'
import { requireAssignableCategory } from '../../utils/categories'

const VALID_FREQUENCIES: SubscriptionFrequency[] = ['monthly', 'yearly', 'weekly']
const VALID_STATUSES: SubscriptionStatus[] = ['active', 'cancelled', 'flagged', 'stale']

interface SubscriptionDetailRow {
  subscription: Subscription
  accountName: string | null
  categoryName: string | null
}

async function loadSubscription(
  db: ReturnType<typeof useDB>,
  userId: string,
  householdId: string | null,
  id: string,
): Promise<SubscriptionDetailRow | null> {
  const row = await db
    .select({
      subscription: subscriptions,
      accountName: accounts.name,
      categoryName: categories.name,
    })
    .from(subscriptions)
    .leftJoin(accounts, eq(accounts.id, subscriptions.accountId))
    .leftJoin(categories, eq(categories.id, subscriptions.categoryId))
    .where(
      and(
        eq(subscriptions.id, id),
        householdId
          ? or(
              eq(subscriptions.userId, userId),
              eq(subscriptions.householdId, householdId),
            )
          : eq(subscriptions.userId, userId),
      ),
    )
    .get()

  return row ?? null
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Subscription id is required' })
  }

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const existing = await loadSubscription(db, sessionUser.id, dbUser?.householdId ?? null, id)

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Subscription not found' })
  }

  const body = await readBody(event)
  const {
    name,
    amount,
    frequency,
    categoryId,
    accountId,
    nextBilling,
    status,
    notes,
    isHousehold,
  } = body ?? {}

  const updates: Partial<typeof subscriptions.$inferInsert> = {}

  if (name !== undefined) {
    if (typeof name !== 'string' || !name.trim()) {
      throw createError({ statusCode: 400, statusMessage: 'name must be a non-empty string' })
    }
    updates.name = name.trim()
  }

  if (amount !== undefined) {
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
      throw createError({ statusCode: 400, statusMessage: 'amount must be a positive number' })
    }
    updates.amount = subscriptionDollarsToCents(amount)
  }

  if (frequency !== undefined) {
    if (typeof frequency !== 'string' || !VALID_FREQUENCIES.includes(frequency as SubscriptionFrequency)) {
      throw createError({
        statusCode: 400,
        statusMessage: `frequency must be one of: ${VALID_FREQUENCIES.join(', ')}`,
      })
    }
    const normalizedFrequency = frequency as SubscriptionFrequency
    updates.frequency = normalizedFrequency
  }

  if (status !== undefined) {
    if (typeof status !== 'string' || !VALID_STATUSES.includes(status as SubscriptionStatus)) {
      throw createError({
        statusCode: 400,
        statusMessage: `status must be one of: ${VALID_STATUSES.join(', ')}`,
      })
    }
    const normalizedStatus = status as SubscriptionStatus
    updates.status = normalizedStatus
  }

  if (categoryId !== undefined) {
    if (categoryId === null || categoryId === '') {
      updates.categoryId = null
    } else if (typeof categoryId === 'string') {
      const category = await requireAssignableCategory(db, sessionUser.id, categoryId)

      updates.categoryId = category.id
    } else {
      throw createError({ statusCode: 400, statusMessage: 'categoryId must be a valid id or null' })
    }
  }

  if (accountId !== undefined) {
    if (accountId === null || accountId === '') {
      updates.accountId = null
    } else if (typeof accountId === 'string') {
      const account = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.id, accountId))
        .get()

      if (!account) {
        throw createError({ statusCode: 404, statusMessage: 'Account not found' })
      }

      const access = await canAccessAccount(db, sessionUser.id, accountId)
      if (!access.canViewTransactions) {
        throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
      }

      updates.accountId = account.id
    } else {
      throw createError({ statusCode: 400, statusMessage: 'accountId must be a valid id or null' })
    }
  }

  if (nextBilling !== undefined) {
    if (nextBilling === null || nextBilling === '') {
      updates.nextBilling = null
    } else if (typeof nextBilling === 'string') {
      const normalized = normalizeIsoDate(nextBilling)
      if (!normalized) {
        throw createError({ statusCode: 400, statusMessage: 'nextBilling must be a valid date string' })
      }
      updates.nextBilling = normalized
    } else {
      throw createError({ statusCode: 400, statusMessage: 'nextBilling must be a valid date string or null' })
    }
  }

  if (notes !== undefined) {
    if (notes === null || notes === '') {
      updates.notes = null
    } else if (typeof notes === 'string') {
      updates.notes = notes.trim() || null
    } else {
      throw createError({ statusCode: 400, statusMessage: 'notes must be a string or null' })
    }
  }

  if (isHousehold !== undefined) {
    if (typeof isHousehold !== 'boolean') {
      throw createError({ statusCode: 400, statusMessage: 'isHousehold must be a boolean' })
    }

    if (isHousehold && !dbUser?.householdId) {
      throw createError({ statusCode: 400, statusMessage: 'Join a household before sharing subscriptions' })
    }

    updates.householdId = isHousehold ? (dbUser?.householdId ?? null) : null
  }

  const nextAmount = updates.amount ?? existing.subscription.amount
  const nextFrequency = (updates.frequency ?? existing.subscription.frequency) as SubscriptionFrequency

  if (updates.amount !== undefined || updates.frequency !== undefined) {
    updates.annualCost = calculateAnnualCost(nextAmount, nextFrequency)
  }

  if (Object.keys(updates).length > 0) {
    await db
      .update(subscriptions)
      .set(updates)
      .where(eq(subscriptions.id, id))
  }

  const updated = await loadSubscription(db, sessionUser.id, dbUser?.householdId ?? null, id)

  if (!updated) {
    throw createError({ statusCode: 404, statusMessage: 'Subscription not found' })
  }

  return serializeSubscription({
    ...updated.subscription,
    accountName: updated.accountName,
    categoryName: updated.categoryName,
  })
})
