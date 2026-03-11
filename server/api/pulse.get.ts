import { eq } from 'drizzle-orm'
import { users } from '../database/schema'
import { useDB } from '../utils/db'
import { calculatePulse } from '../utils/pulse'

function toDollars(cents: number) {
  return cents / 100
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (!dbUser) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const pulseResult = await calculatePulse(db, sessionUser.id, dbUser.householdId)

  return {
    pulse: toDollars(pulseResult.pulse),
    isHousehold: pulseResult.isHousehold,
    breakdown: {
      checkingBalance: toDollars(pulseResult.breakdown.checkingBalance),
      sharedCheckingBalance: toDollars(pulseResult.breakdown.sharedCheckingBalance),
      upcomingBills: toDollars(pulseResult.breakdown.upcomingBills),
      minDebtPayments: toDollars(pulseResult.breakdown.minDebtPayments),
      debtCardCount: pulseResult.breakdown.debtCardCount,
      savingsContributions: toDollars(pulseResult.breakdown.savingsContributions),
      savingsBucketCount: pulseResult.breakdown.savingsBucketCount,
      pendingTransactions: toDollars(pulseResult.breakdown.pendingTransactions),
    },
    budgetStatus: {
      totalBudgeted: toDollars(pulseResult.budgetStatus.totalBudgeted),
      totalSpent: toDollars(pulseResult.budgetStatus.totalSpent),
      percentUsed: pulseResult.budgetStatus.percentUsed,
      categories: pulseResult.budgetStatus.categories.map(category => ({
        categoryId: category.categoryId,
        categoryName: category.categoryName,
        budgetAmount: toDollars(category.budgetAmount),
        spent: toDollars(category.spent),
        remaining: toDollars(category.remaining),
        percentUsed: category.percentUsed,
      })),
    },
  }
})
