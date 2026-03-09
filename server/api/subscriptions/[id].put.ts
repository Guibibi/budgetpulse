import { and, eq } from 'drizzle-orm'
import {
  accounts,
  categories,
  subscriptions,
  type Subscription,
} from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  calculateAnnualCost,
  normalizeIsoDate,
  resolveAccessibleCategory,
  serializeSubscription,
  subscriptionDollarsToCents,
  type SubscriptionFrequency,
  type SubscriptionStatus,
} from '../../utils/subscriptions'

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
    .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, userId)))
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
  const existing = await loadSubscription(db, sessionUser.id, id)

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
    updates.frequency = frequency
  }

  if (status !== undefined) {
    if (typeof status !== 'string' || !VALID_STATUSES.includes(status as SubscriptionStatus)) {
      throw createError({
        statusCode: 400,
        statusMessage: `status must be one of: ${VALID_STATUSES.join(', ')}`,
      })
    }
    updates.status = status
  }

  if (categoryId !== undefined) {
    if (categoryId === null || categoryId === '') {
      updates.categoryId = null
    } else if (typeof categoryId === 'string') {
      const category = await resolveAccessibleCategory(db, sessionUser.id, categoryId)

      if (!category) {
        throw createError({ statusCode: 404, statusMessage: 'Category not found' })
      }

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
        .where(and(eq(accounts.id, accountId), eq(accounts.userId, sessionUser.id)))
        .get()

      if (!account) {
        throw createError({ statusCode: 404, statusMessage: 'Account not found' })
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

  const nextAmount = updates.amount ?? existing.subscription.amount
  const nextFrequency = (updates.frequency ?? existing.subscription.frequency) as SubscriptionFrequency

  if (updates.amount !== undefined || updates.frequency !== undefined) {
    updates.annualCost = calculateAnnualCost(nextAmount, nextFrequency)
  }

  if (Object.keys(updates).length > 0) {
    await db
      .update(subscriptions)
      .set(updates)
      .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, sessionUser.id)))
  }

  const updated = await loadSubscription(db, sessionUser.id, id)

  if (!updated) {
    throw createError({ statusCode: 404, statusMessage: 'Subscription not found' })
  }

  return serializeSubscription({
    ...updated.subscription,
    accountName: updated.accountName,
    categoryName: updated.categoryName,
  })
})
