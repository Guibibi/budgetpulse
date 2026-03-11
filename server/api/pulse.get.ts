import { eq } from 'drizzle-orm'
import { lmConnections } from '../database/schema'
import { useDB } from '../utils/db'
import { LMConnectionMissingError } from '../utils/lm-cache'
import { calculatePulse } from '../utils/pulse'

function toDollars(cents: number) {
  return cents / 100
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const connection = await db
    .select({
      lastSyncedAt: lmConnections.lastSyncedAt,
      syncStatus: lmConnections.syncStatus,
      errorMessage: lmConnections.errorMessage,
    })
    .from(lmConnections)
    .where(eq(lmConnections.userId, sessionUser.id))
    .get()

  if (!connection) {
    return {
      connected: false,
      pulse: 0,
      breakdown: {
        checkingBalance: 0,
        upcomingBills: 0,
        minDebtPayments: 0,
        debtCardCount: 0,
        savingsContributions: 0,
        savingsBucketCount: 0,
        pendingTransactions: 0,
      },
      budgetStatus: {
        totalBudgeted: 0,
        totalSpent: 0,
        percentUsed: 0,
        categories: [],
      },
      sync: {
        lastSyncedAt: null,
        syncStatus: 'idle',
        errorMessage: null,
      },
    }
  }

  try {
    const pulseResult = await calculatePulse(db, sessionUser.id)

    return {
      connected: true,
      pulse: toDollars(pulseResult.pulse),
      breakdown: {
        checkingBalance: toDollars(pulseResult.breakdown.checkingBalance),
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
      sync: {
        lastSyncedAt: connection.lastSyncedAt,
        syncStatus: connection.syncStatus,
        errorMessage: connection.errorMessage,
      },
    }
  } catch (error: unknown) {
    if (error instanceof LMConnectionMissingError) {
      return {
        connected: false,
        pulse: 0,
        breakdown: {
          checkingBalance: 0,
          upcomingBills: 0,
          minDebtPayments: 0,
          debtCardCount: 0,
          savingsContributions: 0,
          savingsBucketCount: 0,
          pendingTransactions: 0,
        },
        budgetStatus: {
          totalBudgeted: 0,
          totalSpent: 0,
          percentUsed: 0,
          categories: [],
        },
        sync: {
          lastSyncedAt: connection.lastSyncedAt,
          syncStatus: connection.syncStatus,
          errorMessage: connection.errorMessage,
        },
      }
    }

    throw error
  }
})
