import { and, eq, gte, inArray, isNotNull, lt, ne, or } from 'drizzle-orm'
import { accounts, categories, recurringExpenses, savingsBuckets, transactions, users } from '../database/schema'
import { useDB } from '../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const dbUser = await db.select().from(users).where(eq(users.id, sessionUser.id)).get()
  if (!dbUser) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })

  const accessibleAccounts = dbUser.householdId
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
            eq(accounts.userId, dbUser.id),
            and(
              eq(accounts.householdId, dbUser.householdId),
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
        .where(eq(accounts.userId, dbUser.id))

  const allAccountIds = accessibleAccounts.map(account => account.id)

  const checkingAccounts = accessibleAccounts.filter(account => account.type === 'checking')
  const checkingBalanceCents = checkingAccounts.reduce((sum, account) => sum + account.balance, 0)

  const sharedCheckingBalanceCents = dbUser.householdId
    ? checkingAccounts
        .filter(account => account.householdId === dbUser.householdId && account.visibility !== 'private')
        .reduce((sum, account) => sum + account.balance, 0)
    : 0

  const today = new Date()
  const in14Days = new Date(today)
  in14Days.setDate(today.getDate() + 14)

  const todayStr = today.toISOString().slice(0, 10)
  const in14DaysStr = in14Days.toISOString().slice(0, 10)

  let upcomingBillsCents = 0
  if (allAccountIds.length > 0) {
    const upcoming = await db
      .select()
      .from(recurringExpenses)
      .where(
        and(
          inArray(recurringExpenses.accountId, allAccountIds),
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

  const activeBuckets = dbUser.householdId
    ? await db
        .select()
        .from(savingsBuckets)
        .where(
          and(
            eq(savingsBuckets.status, 'active'),
            or(
              eq(savingsBuckets.userId, dbUser.id),
              eq(savingsBuckets.householdId, dbUser.householdId),
            ),
          ),
        )
    : await db
        .select()
        .from(savingsBuckets)
        .where(and(eq(savingsBuckets.userId, dbUser.id), eq(savingsBuckets.status, 'active')))

  const savingsContributionsCents = activeBuckets.reduce((sum, bucket) => sum + bucket.monthlyContribution, 0)
  const savingsBucketCount = activeBuckets.length

  let pendingCents = 0
  if (allAccountIds.length > 0) {
    const pendingTxns = await db
      .select()
      .from(transactions)
      .where(
        and(
          inArray(transactions.accountId, allAccountIds),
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
    .select({ budgetAmount: categories.budgetAmount })
    .from(categories)
    .where(
      dbUser.householdId
        ? or(
            eq(categories.userId, dbUser.id),
            eq(categories.householdId, dbUser.householdId),
          )
        : eq(categories.userId, dbUser.id),
    )

  const totalBudgetedCents = categoryRows.reduce((sum, row) => sum + row.budgetAmount, 0)

  let totalSpentCents = 0
  if (allAccountIds.length > 0) {
    const budgetTxns = await db
      .select({ amount: transactions.amount })
      .from(transactions)
      .where(
        and(
          inArray(transactions.accountId, allAccountIds),
          isNotNull(transactions.categoryId),
          gte(transactions.date, monthStartStr),
          lt(transactions.date, nextMonthStartStr),
          lt(transactions.amount, 0),
        ),
      )

    totalSpentCents = budgetTxns.reduce((sum, tx) => sum + Math.abs(tx.amount), 0)
  }

  const budgetPercentUsed = totalBudgetedCents > 0 ? (totalSpentCents / totalBudgetedCents) * 100 : 0

  const pulseCents =
    checkingBalanceCents -
    upcomingBillsCents -
    minDebtPaymentsCents -
    savingsContributionsCents -
    pendingCents

  return {
    pulse: pulseCents / 100,
    isHousehold: dbUser.householdId != null,
    breakdown: {
      checkingBalance: checkingBalanceCents / 100,
      sharedCheckingBalance: sharedCheckingBalanceCents / 100,
      upcomingBills: upcomingBillsCents / 100,
      minDebtPayments: minDebtPaymentsCents / 100,
      debtCardCount,
      savingsContributions: savingsContributionsCents / 100,
      savingsBucketCount,
      pendingTransactions: pendingCents / 100,
    },
    budgetStatus: {
      totalBudgeted: totalBudgetedCents / 100,
      totalSpent: totalSpentCents / 100,
      percentUsed: budgetPercentUsed,
    },
  }
})
