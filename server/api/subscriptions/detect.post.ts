import { and, eq, ne, or } from 'drizzle-orm'
import { accounts, subscriptions, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  detectRecurringPatterns,
  namesLikelyMatch,
  type DetectedPattern,
  type SubscriptionFrequency,
} from '../../utils/subscriptions'

interface DetectionSuggestion {
  merchantName: string
  amount: number
  frequency: SubscriptionFrequency
  confidence: number
  lastSeen: string
  occurrences: number
  accountId: string
  accountName: string
}

function toDollars(cents: number) {
  return Math.round(cents) / 100
}

function hasRegularFrequency(
  pattern: DetectedPattern,
): pattern is DetectedPattern & { estimatedFrequency: SubscriptionFrequency } {
  return pattern.estimatedFrequency !== 'irregular'
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const accountRows = dbUser?.householdId
    ? await db
        .select({
          id: accounts.id,
          userId: accounts.userId,
          visibility: accounts.visibility,
        })
        .from(accounts)
        .where(
          or(
            eq(accounts.userId, sessionUser.id),
            and(
              eq(accounts.householdId, dbUser.householdId),
              ne(accounts.visibility, 'private'),
            ),
          ),
        )
    : await db
        .select({
          id: accounts.id,
          userId: accounts.userId,
          visibility: accounts.visibility,
        })
        .from(accounts)
        .where(eq(accounts.userId, sessionUser.id))

  const transactionVisibleAccountIds = accountRows
    .filter(account => account.userId === sessionUser.id || account.visibility !== 'balance_only')
    .map(account => account.id)

  const patterns = await detectRecurringPatterns(db, sessionUser.id, transactionVisibleAccountIds)
  if (patterns.length === 0) {
    return { suggestions: [] }
  }

  const trackedSubscriptions = await db
    .select({ name: subscriptions.name })
    .from(subscriptions)
    .where(
      dbUser?.householdId
        ? or(
            eq(subscriptions.userId, sessionUser.id),
            eq(subscriptions.householdId, dbUser.householdId),
          )
        : eq(subscriptions.userId, sessionUser.id),
    )

  const trackedNames = trackedSubscriptions.map(row => row.name)

  const suggestions: DetectionSuggestion[] = patterns
    .filter(hasRegularFrequency)
    .filter(pattern => !trackedNames.some(name => namesLikelyMatch(name, pattern.merchantName)))
    .map(pattern => ({
      merchantName: pattern.merchantName,
      amount: toDollars(pattern.estimatedAmount),
      frequency: pattern.estimatedFrequency,
      confidence: pattern.confidence,
      lastSeen: pattern.lastSeen,
      occurrences: pattern.occurrences,
      accountId: pattern.accountId,
      accountName: pattern.accountName,
    }))

  return { suggestions }
})
