import { and, eq, ne, or } from 'drizzle-orm'
import { accounts, dismissedPatterns, subscriptions, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { detectRecurringPatterns, namesLikelyMatch } from '../../utils/subscriptions'

function toDollars(cents: number) {
  return Math.round(cents) / 100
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

  const confirmedRows = await db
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

  const dismissedRows = await db
    .select({ merchantName: dismissedPatterns.merchantName })
    .from(dismissedPatterns)
    .where(eq(dismissedPatterns.userId, sessionUser.id))

  const confirmedNames = confirmedRows.map(row => row.name)
  const dismissedNames = dismissedRows.map(row => row.merchantName)

  const unconfirmed = patterns.filter((pattern) => {
    const isConfirmed = confirmedNames.some(name => namesLikelyMatch(name, pattern.merchantName))
    if (isConfirmed) return false

    const isDismissed = dismissedNames.some(name => namesLikelyMatch(name, pattern.merchantName))
    if (isDismissed) return false

    return true
  })

  return {
    patterns: unconfirmed.map(pattern => ({
      merchantName: pattern.merchantName,
      estimatedAmount: toDollars(pattern.estimatedAmount),
      estimatedFrequency: pattern.estimatedFrequency,
      occurrences: pattern.occurrences,
      confidence: pattern.confidence,
      lastSeen: pattern.lastSeen,
      sampleTransactionIds: pattern.sampleTransactionIds,
      accountId: pattern.accountId,
      accountName: pattern.accountName,
    })),
  }
})
