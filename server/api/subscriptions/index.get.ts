import { and, eq, or } from 'drizzle-orm'
import { accounts, categories, subscriptions, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  reconcileStaleSubscriptionStatuses,
  serializeSubscription,
  type SubscriptionStatus,
} from '../../utils/subscriptions'

const VALID_STATUSES: SubscriptionStatus[] = ['active', 'cancelled', 'flagged', 'stale']

const STATUS_PRIORITY: Record<SubscriptionStatus, number> = {
  active: 0,
  flagged: 1,
  stale: 2,
  cancelled: 3,
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const query = getQuery(event)

  const requestedStatus = query.status
  if (requestedStatus != null) {
    if (typeof requestedStatus !== 'string' || !VALID_STATUSES.includes(requestedStatus as SubscriptionStatus)) {
      throw createError({
        statusCode: 400,
        statusMessage: `status must be one of: ${VALID_STATUSES.join(', ')}`,
      })
    }
  }

  const db = useDB()

  await reconcileStaleSubscriptionStatuses(db, sessionUser.id)

  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const conditions = [
    dbUser?.householdId
      ? or(
          eq(subscriptions.userId, sessionUser.id),
          eq(subscriptions.householdId, dbUser.householdId),
        )
      : eq(subscriptions.userId, sessionUser.id),
  ]

  if (typeof requestedStatus === 'string') {
    conditions.push(eq(subscriptions.status, requestedStatus as SubscriptionStatus))
  }

  const rows = await db
    .select({
      subscription: subscriptions,
      categoryName: categories.name,
      accountName: accounts.name,
    })
    .from(subscriptions)
    .leftJoin(categories, eq(categories.id, subscriptions.categoryId))
    .leftJoin(accounts, eq(accounts.id, subscriptions.accountId))
    .where(and(...conditions))

  return rows
    .map(row => serializeSubscription({
      ...row.subscription,
      categoryName: row.categoryName,
      accountName: row.accountName,
    }))
    .sort((a, b) => {
      const statusDelta = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]
      if (statusDelta !== 0) return statusDelta
      if (b.annualCost !== a.annualCost) return b.annualCost - a.annualCost
      return a.name.localeCompare(b.name)
    })
})
