import { and, eq, gte, inArray, isNotNull, lt, ne, or } from 'drizzle-orm'
import { accounts, categories, recurringExpenses, savingsBuckets, transactions } from '../database/schema'
import type { useDB } from './db'

type DB = ReturnType<typeof useDB>

export interface PulseBreakdown {
  checkingBalance: number
  sharedCheckingBalance: number
  upcomingBills: number
  minDebtPayments: number
  savingsContributions: number
  pendingTransactions: number
  debtCardCount: number
  savingsBucketCount: number
}

export interface BudgetCategoryStatus {
  categoryId: string
  categoryName: string
  budgetAmount: number
  spent: number
  remaining: number
  percentUsed: number
}

export interface PulseResult {
  pulse: number
  isHousehold: boolean
  breakdown: PulseBreakdown
  budgetStatus: {
    totalBudgeted: number
    totalSpent: number
    percentUsed: number
    categories: BudgetCategoryStatus[]
  }
}

export async function calculatePulse(
  db: DB,
  userId: string,
  householdId: string | null,
): Promise<PulseResult> {
  const accessibleAccounts = householdId
    ? await db
        .select({
          id: accounts.id,
          type: accounts.type,
          balance: accounts.balance,
          householdId: accounts.householdId,
          visibility: accounts.visibility,
        })
        .from(accounts)
        .where(
          or(
            eq(accounts.userId, userId),
            and(
              eq(accounts.householdId, householdId),
              ne(accounts.visibility, 'private'),
            ),
          ),
        )
    : await db
        .select({
          id: accounts.id,
          type: accounts.type,
          balance: accounts.balance,
          householdId: accounts.householdId,
          visibility: accounts.visibility,
        })
        .from(accounts)
        .where(eq(accounts.userId, userId))

  const accountIds = accessibleAccounts.map(account => account.id)

  const checkingAccounts = accessibleAccounts.filter(account => account.type === 'checking')
  const checkingBalanceCents = checkingAccounts.reduce((sum, account) => sum + account.balance, 0)

  const sharedCheckingBalanceCents = householdId
    ? checkingAccounts
        .filter(account => account.householdId === householdId && account.visibility !== 'private')
        .reduce((sum, account) => sum + account.balance, 0)
    : 0

  const today = new Date()
  const in14Days = new Date(today)
  in14Days.setUTCDate(in14Days.getUTCDate() + 14)

  const todayStr = today.toISOString().slice(0, 10)
  const in14DaysStr = in14Days.toISOString().slice(0, 10)

  let upcomingBillsCents = 0
  if (accountIds.length > 0) {
    const upcoming = await db
      .select({ amount: recurringExpenses.amount })
      .from(recurringExpenses)
      .where(
        and(
          inArray(recurringExpenses.accountId, accountIds),
          gte(recurringExpenses.nextDue, todayStr),
          lt(recurringExpenses.nextDue, in14DaysStr),
        ),
      )

    upcomingBillsCents = upcoming.reduce((sum, expense) => sum + Math.abs(expense.amount), 0)
  }

  const creditCards = accessibleAccounts.filter(account => account.type === 'credit_card')
  const minDebtPaymentsCents = creditCards.reduce((sum, card) => {
    const balance = Math.abs(card.balance)
    if (balance <= 0) return sum
    const minPayment = Math.max(Math.round(balance * 0.02), 1000)
    return sum + minPayment
  }, 0)

  const debtCardCount = creditCards.filter(card => Math.abs(card.balance) > 0).length

  const activeBuckets = householdId
    ? await db
        .select({ monthlyContribution: savingsBuckets.monthlyContribution })
        .from(savingsBuckets)
        .where(
          and(
            eq(savingsBuckets.status, 'active'),
            or(
              eq(savingsBuckets.userId, userId),
              eq(savingsBuckets.householdId, householdId),
            ),
          ),
        )
    : await db
        .select({ monthlyContribution: savingsBuckets.monthlyContribution })
        .from(savingsBuckets)
        .where(and(eq(savingsBuckets.userId, userId), eq(savingsBuckets.status, 'active')))

  const savingsContributionsCents = activeBuckets.reduce((sum, bucket) => sum + bucket.monthlyContribution, 0)
  const savingsBucketCount = activeBuckets.length

  let pendingCents = 0
  if (accountIds.length > 0) {
    const pendingTxns = await db
      .select({ amount: transactions.amount })
      .from(transactions)
      .where(
        and(
          inArray(transactions.accountId, accountIds),
          eq(transactions.isPending, true),
          lt(transactions.amount, 0),
        ),
      )

    pendingCents = pendingTxns.reduce((sum, tx) => sum + Math.abs(tx.amount), 0)
  }

  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
  const nextMonthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1))
  const monthStartStr = monthStart.toISOString().slice(0, 10)
  const nextMonthStartStr = nextMonthStart.toISOString().slice(0, 10)

  const categoryRows = await db
    .select({
      id: categories.id,
      name: categories.name,
      budgetAmount: categories.budgetAmount,
    })
    .from(categories)
    .where(
      householdId
        ? or(
            eq(categories.userId, userId),
            eq(categories.householdId, householdId),
          )
        : eq(categories.userId, userId),
    )

  const totalBudgetedCents = categoryRows.reduce((sum, row) => sum + row.budgetAmount, 0)

  const spentByCategory = new Map<string, number>()
  let totalSpentCents = 0

  if (accountIds.length > 0) {
    const budgetTxns = await db
      .select({
        amount: transactions.amount,
        categoryId: transactions.categoryId,
      })
      .from(transactions)
      .where(
        and(
          inArray(transactions.accountId, accountIds),
          isNotNull(transactions.categoryId),
          gte(transactions.date, monthStartStr),
          lt(transactions.date, nextMonthStartStr),
          lt(transactions.amount, 0),
        ),
      )

    for (const tx of budgetTxns) {
      const amount = Math.abs(tx.amount)
      totalSpentCents += amount

      if (!tx.categoryId) continue
      spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) ?? 0) + amount)
    }
  }

  const budgetCategories = categoryRows
    .map((category): BudgetCategoryStatus => {
      const spent = spentByCategory.get(category.id) ?? 0
      const remaining = category.budgetAmount - spent
      const percentUsed = category.budgetAmount > 0
        ? Math.max(0, (spent / category.budgetAmount) * 100)
        : 0

      return {
        categoryId: category.id,
        categoryName: category.name,
        budgetAmount: category.budgetAmount,
        spent,
        remaining,
        percentUsed,
      }
    })
    .sort((a, b) => b.percentUsed - a.percentUsed)

  const budgetPercentUsed = totalBudgetedCents > 0
    ? (totalSpentCents / totalBudgetedCents) * 100
    : 0

  const pulseCents =
    checkingBalanceCents -
    upcomingBillsCents -
    minDebtPaymentsCents -
    savingsContributionsCents -
    pendingCents

  return {
    pulse: pulseCents,
    isHousehold: householdId != null,
    breakdown: {
      checkingBalance: checkingBalanceCents,
      sharedCheckingBalance: sharedCheckingBalanceCents,
      upcomingBills: upcomingBillsCents,
      minDebtPayments: minDebtPaymentsCents,
      debtCardCount,
      savingsContributions: savingsContributionsCents,
      savingsBucketCount,
      pendingTransactions: pendingCents,
    },
    budgetStatus: {
      totalBudgeted: totalBudgetedCents,
      totalSpent: totalSpentCents,
      percentUsed: budgetPercentUsed,
      categories: budgetCategories,
    },
  }
}
