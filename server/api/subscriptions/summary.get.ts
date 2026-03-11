import { and, eq, ne, or } from 'drizzle-orm'
import { accounts, dismissedPatterns, subscriptions, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  detectRecurringPatterns,
  namesLikelyMatch,
  reconcileStaleSubscriptionStatuses,
} from '../../utils/subscriptions'

function toDollars(cents: number) {
  return Math.round(cents) / 100
}

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (dbUser?.householdId) {
    const members = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.householdId, dbUser.householdId))
    await Promise.all(members.map(member => reconcileStaleSubscriptionStatuses(db, member.id)))
  } else {
    await reconcileStaleSubscriptionStatuses(db, sessionUser.id)
  }

  const rows = await db
    .select()
    .from(subscriptions)
    .where(
      dbUser?.householdId
        ? or(
            eq(subscriptions.userId, sessionUser.id),
            eq(subscriptions.householdId, dbUser.householdId),
          )
        : eq(subscriptions.userId, sessionUser.id),
    )

  const active = rows.filter(row => row.status === 'active')
  const flaggedCount = rows.filter(row => row.status === 'flagged').length
  const staleCount = rows.filter(row => row.status === 'stale').length
  const cancelledCount = rows.filter(row => row.status === 'cancelled').length

  const totalAnnualCents = active.reduce((sum, row) => sum + row.annualCost, 0)
  const totalMonthly = totalAnnualCents / 12 / 100

  const topSubscriptions = active
    .slice()
    .sort((a, b) => b.annualCost - a.annualCost || a.name.localeCompare(b.name))
    .slice(0, 5)
    .map(sub => ({
      id: sub.id,
      name: sub.name,
      amount: toDollars(sub.amount),
      frequency: sub.frequency,
      annualCost: toDollars(sub.annualCost),
    }))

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

  const dismissedRows = await db
    .select({ merchantName: dismissedPatterns.merchantName })
    .from(dismissedPatterns)
    .where(eq(dismissedPatterns.userId, sessionUser.id))

  const confirmedNames = rows.map(row => row.name)
  const dismissedNames = dismissedRows.map(row => row.merchantName)

  const unconfirmedCount = patterns.filter((pattern) => {
    const isConfirmed = confirmedNames.some(name => namesLikelyMatch(name, pattern.merchantName))
    if (isConfirmed) return false

    const isDismissed = dismissedNames.some(name => namesLikelyMatch(name, pattern.merchantName))
    if (isDismissed) return false

    return true
  }).length

  return {
    totalMonthly: roundCurrency(totalMonthly),
    totalAnnual: toDollars(totalAnnualCents),
    activeCount: active.length,
    flaggedCount,
    staleCount,
    cancelledCount,
    unconfirmedCount,
    topSubscriptions,
  }
})
