import { and, eq } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { accounts, subscriptions, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  calculateAnnualCost,
  normalizeIsoDate,
  serializeSubscription,
  subscriptionDollarsToCents,
  type SubscriptionFrequency,
} from '../../utils/subscriptions'
import { canAccessAccount } from '../../utils/household'
import { requireAssignableCategory } from '../../utils/categories'

const VALID_FREQUENCIES: SubscriptionFrequency[] = ['monthly', 'yearly', 'weekly']

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)

  const {
    name,
    amount,
    frequency,
    categoryId,
    accountId,
    nextBilling,
    notes,
    isHousehold,
  } = body ?? {}

  if (!name || typeof name !== 'string' || !name.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'name is required' })
  }

  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'amount must be a positive number' })
  }

  if (typeof frequency !== 'string' || !VALID_FREQUENCIES.includes(frequency as SubscriptionFrequency)) {
    throw createError({
      statusCode: 400,
      statusMessage: `frequency must be one of: ${VALID_FREQUENCIES.join(', ')}`,
    })
  }
  const normalizedFrequency = frequency as SubscriptionFrequency

  let normalizedNextBilling: string | null = null
  if (nextBilling != null) {
    if (typeof nextBilling !== 'string') {
      throw createError({ statusCode: 400, statusMessage: 'nextBilling must be a valid date string' })
    }

    normalizedNextBilling = normalizeIsoDate(nextBilling)
    if (!normalizedNextBilling) {
      throw createError({ statusCode: 400, statusMessage: 'nextBilling must be a valid date string' })
    }
  }

  if (notes != null && typeof notes !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'notes must be a string' })
  }

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (isHousehold === true && !dbUser?.householdId) {
    throw createError({ statusCode: 400, statusMessage: 'Join a household before creating shared subscriptions' })
  }

  let accountName: string | null = null
  let normalizedAccountId: string | null = null
  if (accountId != null) {
    if (typeof accountId !== 'string' || !accountId.trim()) {
      throw createError({ statusCode: 400, statusMessage: 'accountId must be a valid id' })
    }

    const account = await db
      .select({ id: accounts.id, name: accounts.name })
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

    normalizedAccountId = account.id
    accountName = account.name
  }

  let categoryName: string | null = null
  let normalizedCategoryId: string | null = null
  if (categoryId != null) {
    if (typeof categoryId !== 'string' || !categoryId.trim()) {
      throw createError({ statusCode: 400, statusMessage: 'categoryId must be a valid id' })
    }

    const category = await requireAssignableCategory(db, sessionUser.id, categoryId)

    normalizedCategoryId = category.id
    categoryName = category.name
  }

  const amountCents = subscriptionDollarsToCents(amount)
  const annualCostCents = calculateAnnualCost(amountCents, normalizedFrequency)

  const created = await db
    .insert(subscriptions)
    .values({
      id: nanoid(),
      userId: sessionUser.id,
      householdId: isHousehold === true ? (dbUser?.householdId ?? null) : null,
      name: name.trim(),
      amount: amountCents,
      frequency: normalizedFrequency,
      annualCost: annualCostCents,
      categoryId: normalizedCategoryId,
      accountId: normalizedAccountId,
      nextBilling: normalizedNextBilling,
      lastSeen: null,
      status: 'active',
      autoDetected: false,
      notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null,
      createdAt: new Date().toISOString(),
    })
    .returning()
    .get()
  if (!created) {
    throw createError({ statusCode: 500, statusMessage: 'Failed to create subscription' })
  }

  return serializeSubscription({
    ...created,
    accountName,
    categoryName,
  })
})
