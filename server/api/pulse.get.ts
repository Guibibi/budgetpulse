import { eq, and, gte, lte, lt, inArray, isNotNull, or } from 'drizzle-orm'
import { accounts, categories, recurringExpenses, savingsBuckets, transactions, users } from '../database/schema'
import { useDB } from '../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const dbUser = await db.select().from(users).where(eq(users.id, sessionUser.id)).get()
  if (!dbUser) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })

  // ── Checking balances ──────────────────────────────────────────────────────
  const checkingAccounts = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, dbUser.id), eq(accounts.type, 'checking')))

  const checkingBalanceCents = checkingAccounts.reduce((sum, a) => sum + a.balance, 0)

  // ── Upcoming bills before payday (next 14 days) ────────────────────────────
  const today = new Date()
  const in14Days = new Date(today)
  in14Days.setDate(today.getDate() + 14)

  const todayStr = today.toISOString().slice(0, 10)
  const in14DaysStr = in14Days.toISOString().slice(0, 10)

  // Get all account IDs that belong to this user
  const allUserAccounts = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.userId, dbUser.id))
  const allAccountIds = allUserAccounts.map(a => a.id)

  let upcomingBillsCents = 0
  if (allAccountIds.length > 0) {
    const upcoming = await db
      .select()
      .from(recurringExpenses)
      .where(
        and(
          inArray(recurringExpenses.accountId, allAccountIds),
          gte(recurringExpenses.nextDue, todayStr),
          lte(recurringExpenses.nextDue, in14DaysStr),
        ),
      )
    upcomingBillsCents = upcoming.reduce((s, r) => s + Math.abs(r.amount), 0)
  }

  // ── Minimum debt payments (credit card accounts) ──────────────────────────
  const creditCards = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, dbUser.id), eq(accounts.type, 'credit_card')))

  // Minimum payment: max(2% of balance, $10) for each card with a positive balance
  const minDebtPaymentsCents = creditCards.reduce((s, card) => {
    const balance = Math.abs(card.balance) // balance stored negative for credit cards owed
    if (balance <= 0) return s
    const minPayment = Math.max(Math.round(balance * 0.02), 1000) // 2% or $10
    return s + minPayment
  }, 0)
  const debtCardCount = creditCards.filter(card => Math.abs(card.balance) > 0).length

  // ── Active savings bucket contributions ───────────────────────────────────
  const activeBuckets = await db
    .select()
    .from(savingsBuckets)
    .where(and(eq(savingsBuckets.userId, dbUser.id), eq(savingsBuckets.status, 'active')))

  const savingsContributionsCents = activeBuckets.reduce((s, b) => s + b.monthlyContribution, 0)
  const savingsBucketCount = activeBuckets.length

  // ── Pending transactions (outgoing) ──────────────────────────────────────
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
    pendingCents = pendingTxns.reduce((s, t) => s + Math.abs(t.amount), 0)
  }

  // ── Budget status (informational) ────────────────────────────────────────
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

  // ── Pulse calculation ─────────────────────────────────────────────────────
  const pulseCents =
    checkingBalanceCents -
    upcomingBillsCents -
    minDebtPaymentsCents -
    savingsContributionsCents -
    pendingCents

  return {
    pulse: pulseCents / 100,
    breakdown: {
      checkingBalance: checkingBalanceCents / 100,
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
