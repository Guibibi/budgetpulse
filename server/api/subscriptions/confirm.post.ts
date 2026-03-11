import { and, eq, lt } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import { accounts, subscriptions, transactions } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  addBillingInterval,
  calculateAnnualCost,
  namesLikelyMatch,
  serializeSubscription,
  subscriptionDollarsToCents,
  type SubscriptionFrequency,
} from '../../utils/subscriptions'
import { requireAssignableCategory } from '../../utils/categories'

const VALID_FREQUENCIES: SubscriptionFrequency[] = ['monthly', 'yearly', 'weekly']

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)
  const {
    merchantName,
    amount,
    frequency,
    accountId,
    categoryId,
    name,
  } = body ?? {}

  if (!merchantName || typeof merchantName !== 'string' || !merchantName.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'merchantName is required' })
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

  if (!accountId || typeof accountId !== 'string' || !accountId.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'accountId is required' })
  }

  if (name != null && (typeof name !== 'string' || !name.trim())) {
    throw createError({ statusCode: 400, statusMessage: 'name must be a non-empty string' })
  }

  const db = useDB()

  const account = await db
    .select({ id: accounts.id, name: accounts.name })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, sessionUser.id)))
    .get()

  if (!account) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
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

  const allExisting = await db
    .select({ id: subscriptions.id, name: subscriptions.name, accountId: subscriptions.accountId })
    .from(subscriptions)
    .where(eq(subscriptions.userId, sessionUser.id))

  const duplicate = allExisting.find(row =>
    namesLikelyMatch(row.name, name ?? merchantName)
    && (row.accountId === null || row.accountId === accountId),
  )

  if (duplicate) {
    throw createError({ statusCode: 409, statusMessage: 'Subscription already exists' })
  }

  const matchingTransactions = await db
    .select({
      description: transactions.description,
      date: transactions.date,
    })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), lt(transactions.amount, 0)))

  const lastSeen = matchingTransactions
    .filter(tx => namesLikelyMatch(tx.description, merchantName))
    .map(tx => tx.date)
    .sort((a, b) => b.localeCompare(a))[0] ?? null

  const baselineDate = lastSeen ?? new Date().toISOString().slice(0, 10)
  const nextBilling = addBillingInterval(baselineDate, normalizedFrequency)
  const amountCents = subscriptionDollarsToCents(amount)

  const created = await db
    .insert(subscriptions)
    .values({
      id: nanoid(),
      userId: sessionUser.id,
      householdId: null,
      name: (name ?? merchantName).trim(),
      amount: amountCents,
      frequency: normalizedFrequency,
      annualCost: calculateAnnualCost(amountCents, normalizedFrequency),
      categoryId: normalizedCategoryId,
      accountId: account.id,
      nextBilling,
      lastSeen,
      status: 'active',
      autoDetected: true,
      notes: null,
      createdAt: new Date().toISOString(),
    })
    .returning()
    .get()
  if (!created) {
    throw createError({ statusCode: 500, statusMessage: 'Failed to create subscription' })
  }

  return serializeSubscription({
    ...created,
    accountName: account.name,
    categoryName,
  })
})
