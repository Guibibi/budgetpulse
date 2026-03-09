import { eq, or } from 'drizzle-orm'
import { subscriptions, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { reconcileStaleSubscriptionStatuses } from '../../utils/subscriptions'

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

  return {
    totalMonthly: roundCurrency(totalMonthly),
    totalAnnual: toDollars(totalAnnualCents),
    activeCount: active.length,
    flaggedCount,
    staleCount,
    cancelledCount,
    topSubscriptions,
  }
})
