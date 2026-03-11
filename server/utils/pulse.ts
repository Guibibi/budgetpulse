import { and, eq, gte, lte } from 'drizzle-orm'
import {
  lmAccountsCache,
  lmCategoriesCache,
  lmRecurringCache,
  savingsBuckets,
} from '../database/schema'
import type { useDB } from './db'
import { ensureWarmLMCache, getConnectedLunchMoneyClient } from './lm-cache'
import { decimalToCents } from './lunchmoney'

type DB = ReturnType<typeof useDB>

export interface PulseBreakdown {
  checkingBalance: number
  upcomingBills: number
  minDebtPayments: number
  savingsContributions: number
  pendingTransactions: number
  debtCardCount: number
  savingsBucketCount: number
}

export interface BudgetCategoryStatus {
  categoryId: number
  categoryName: string
  budgetAmount: number
  spent: number
  remaining: number
  percentUsed: number
}

export interface PulseResult {
  pulse: number
  breakdown: PulseBreakdown
  budgetStatus: {
    totalBudgeted: number
    totalSpent: number
    percentUsed: number
    categories: BudgetCategoryStatus[]
  }
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

function monthRange(date = new Date()) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))
  return {
    startDate: isoDate(start),
    endDate: isoDate(end),
  }
}

function roundPercent(value: number) {
  return Math.round(value * 100) / 100
}

export async function calculatePulse(db: DB, userId: string): Promise<PulseResult> {
  await ensureWarmLMCache(db, userId)

  const { client } = await getConnectedLunchMoneyClient(db, userId)

  const [cachedAccounts, recurringItems, activeBuckets, categories] = await Promise.all([
    db
      .select({
        type: lmAccountsCache.type,
        balance: lmAccountsCache.balance,
      })
      .from(lmAccountsCache)
      .where(eq(lmAccountsCache.userId, userId)),
    db
      .select({ amount: lmRecurringCache.amount })
      .from(lmRecurringCache)
      .where(
        and(
          eq(lmRecurringCache.userId, userId),
          gte(lmRecurringCache.nextDate, isoDate(new Date())),
          lte(lmRecurringCache.nextDate, isoDate(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000))),
        ),
      ),
    db
      .select({ monthlyContribution: savingsBuckets.monthlyContribution })
      .from(savingsBuckets)
      .where(
        and(
          eq(savingsBuckets.userId, userId),
          eq(savingsBuckets.status, 'active'),
        ),
      ),
    db
      .select({
        id: lmCategoriesCache.lmCategoryId,
        name: lmCategoriesCache.name,
        isIncome: lmCategoriesCache.isIncome,
      })
      .from(lmCategoriesCache)
      .where(eq(lmCategoriesCache.userId, userId)),
  ])

  const checkingBalance = cachedAccounts
    .filter(account => account.type === 'cash')
    .reduce((sum, account) => sum + account.balance, 0)

  const creditCardBalances = cachedAccounts
    .filter(account => account.type === 'credit')
    .map(account => Math.max(0, Math.abs(account.balance)))

  const minDebtPayments = creditCardBalances.reduce((sum, balance) => {
    if (balance <= 0) return sum
    const minimum = Math.max(Math.round(balance * 0.02), 1000)
    return sum + Math.min(minimum, balance)
  }, 0)

  const debtCardCount = creditCardBalances.filter(balance => balance > 0).length

  const upcomingBills = recurringItems.reduce((sum, item) => sum + Math.abs(item.amount), 0)

  const savingsContributions = activeBuckets.reduce((sum, bucket) => sum + bucket.monthlyContribution, 0)
  const savingsBucketCount = activeBuckets.length

  let pendingTransactions = 0
  try {
    const today = new Date()
    const pendingStart = new Date(today)
    pendingStart.setUTCDate(pendingStart.getUTCDate() - 30)

    const pending = await client.getTransactions({
      startDate: isoDate(pendingStart),
      endDate: isoDate(today),
      isPending: true,
      includePending: true,
      limit: 1000,
    })

    pendingTransactions = pending.reduce((sum, tx) => {
      const cents = decimalToCents(tx.amount)
      if (cents <= 0) return sum
      return sum + cents
    }, 0)
  } catch {
    pendingTransactions = 0
  }

  let budgetCategories: BudgetCategoryStatus[] = []
  let totalBudgeted = 0
  let totalSpent = 0

  try {
    const { startDate, endDate } = monthRange()
    const summary = await client.getBudgetSummary(startDate, endDate)
    const categoriesById = new Map(categories.map(category => [category.id, category]))

    budgetCategories = summary.categories
      .map((category) => {
        const categoryMeta = categoriesById.get(category.category_id)
        if (categoryMeta?.isIncome) {
          return null
        }

        const budgeted = Math.max(0, decimalToCents(category.totals.budgeted ?? 0))
        const spent = Math.max(0, decimalToCents((category.totals.other_activity ?? 0) + (category.totals.recurring_activity ?? 0)))
        const remaining = budgeted - spent
        const percentUsed = budgeted > 0
          ? roundPercent((spent / budgeted) * 100)
          : 0

        totalBudgeted += budgeted
        totalSpent += spent

        return {
          categoryId: category.category_id,
          categoryName: categoryMeta?.name ?? `Category #${category.category_id}`,
          budgetAmount: budgeted,
          spent,
          remaining,
          percentUsed,
        }
      })
      .filter((category): category is BudgetCategoryStatus => category != null)
      .sort((a, b) => b.percentUsed - a.percentUsed)
  } catch {
    budgetCategories = []
    totalBudgeted = 0
    totalSpent = 0
  }

  const budgetPercentUsed = totalBudgeted > 0
    ? roundPercent((totalSpent / totalBudgeted) * 100)
    : 0

  const pulse = checkingBalance
    - upcomingBills
    - minDebtPayments
    - savingsContributions
    - pendingTransactions

  return {
    pulse,
    breakdown: {
      checkingBalance,
      upcomingBills,
      minDebtPayments,
      debtCardCount,
      savingsContributions,
      savingsBucketCount,
      pendingTransactions,
    },
    budgetStatus: {
      totalBudgeted,
      totalSpent,
      percentUsed: budgetPercentUsed,
      categories: budgetCategories,
    },
  }
}
