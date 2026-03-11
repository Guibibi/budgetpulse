import { and, asc, eq, gte, inArray, isNotNull, lt, ne, not, or } from 'drizzle-orm'
import { accounts, categories, recurringExpenses, savingsBuckets, transactions, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { calculatePulse } from '../../utils/pulse'

type Verdict = 'go_for_it' | 'think_twice' | 'tight' | 'not_now'

function toDollars(cents: number) {
  return Math.round(cents) / 100
}

function formatDollars(cents: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(toDollars(cents))
}

function buildMessage(verdict: Verdict, pulseAfterCents: number, budgetExceeded: boolean): string {
  const pulseAfter = formatDollars(pulseAfterCents)

  switch (verdict) {
    case 'go_for_it':
      return `You've got room for this. Your Pulse stays healthy at ${pulseAfter} after.`
    case 'think_twice':
      return budgetExceeded
        ? `This would push your budget over. Your Pulse lands at ${pulseAfter} — doable, but keep an eye on that category.`
        : `You can swing it, but it'll leave your Pulse at ${pulseAfter} — a bit thin for the rest of the month.`
    case 'tight':
      return `This month is already stretched. Pulse would drop to ${pulseAfter}. Maybe wait until next cycle?`
    case 'not_now':
      return pulseAfterCents <= 0
        ? 'This would put your Pulse in the red. Better to wait for a fresh cycle.'
        : "Your Pulse is already at its limit. This one's better left for later."
  }
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)

  const amount = body?.amount
  const description = body?.description
  const categoryId = body?.categoryId

  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'amount must be a positive number' })
  }

  if (description != null && typeof description !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'description must be a string' })
  }

  if (categoryId != null && typeof categoryId !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'categoryId must be a string' })
  }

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

  const amountCents = Math.round(amount * 100)
  const pulseNowCents = pulseResult.pulse
  const pulseAfterCents = pulseNowCents - amountCents

  let budgetCategoryName: string | null = null
  let budgetRemainingAfterCents: number | null = null
  let budgetUsedPercentAfter: number | null = null

  if (typeof categoryId === 'string' && categoryId.trim().length > 0) {
    const category = pulseResult.budgetStatus.categories.find(item => item.categoryId === categoryId)

    if (category) {
      budgetCategoryName = category.categoryName
      budgetRemainingAfterCents = category.remaining - amountCents

      if (category.budgetAmount > 0) {
        budgetUsedPercentAfter = ((category.spent + amountCents) / category.budgetAmount) * 100
      } else {
        budgetUsedPercentAfter = 0
      }
    }
  }

  const accountRows = dbUser.householdId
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

  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  const monthStartStr = monthStart.toISOString().slice(0, 10)
  const nextMonthStartStr = nextMonthStart.toISOString().slice(0, 10)

  let monthlyDiscretionarySpentCents = 0
  if (transactionVisibleAccountIds.length > 0) {
    const recurringCategoryRows = await db
      .select({ categoryId: recurringExpenses.categoryId })
      .from(recurringExpenses)
      .where(
        and(
          inArray(recurringExpenses.accountId, transactionVisibleAccountIds),
          isNotNull(recurringExpenses.categoryId),
        ),
      )

    const recurringCategoryIds = [...new Set(
      recurringCategoryRows
        .map(row => row.categoryId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    )]

    const discretionaryConditions = [
      inArray(transactions.accountId, transactionVisibleAccountIds),
      gte(transactions.date, monthStartStr),
      lt(transactions.date, nextMonthStartStr),
      lt(transactions.amount, 0),
      isNotNull(transactions.categoryId),
      eq(categories.isEssential, false),
      eq(transactions.isRecurring, false),
    ]

    if (recurringCategoryIds.length > 0) {
      discretionaryConditions.push(not(inArray(transactions.categoryId, recurringCategoryIds)))
    }

    const discretionaryRows = await db
      .select({ amount: transactions.amount })
      .from(transactions)
      .innerJoin(categories, eq(categories.id, transactions.categoryId))
      .where(and(...discretionaryConditions))

    monthlyDiscretionarySpentCents = discretionaryRows.reduce((sum, row) => sum + Math.abs(row.amount), 0)
  }

  const nearestGoal = await db
    .select({
      name: savingsBuckets.name,
      monthlyContribution: savingsBuckets.monthlyContribution,
    })
    .from(savingsBuckets)
    .where(
      and(
        dbUser.householdId
          ? or(
              eq(savingsBuckets.userId, sessionUser.id),
              eq(savingsBuckets.householdId, dbUser.householdId),
            )
          : eq(savingsBuckets.userId, sessionUser.id),
        isNotNull(savingsBuckets.targetDate),
        lt(savingsBuckets.currentAmount, savingsBuckets.targetAmount),
      ),
    )
    .orderBy(asc(savingsBuckets.targetDate))
    .limit(1)

  let savingsGoalName: string | null = null
  let savingsGoalDaysDelayed: number | null = null

  if (nearestGoal[0]) {
    savingsGoalName = nearestGoal[0].name
    if (nearestGoal[0].monthlyContribution > 0) {
      savingsGoalDaysDelayed = Math.round((amountCents / nearestGoal[0].monthlyContribution) * 30)
    }
  }

  const budgetExceeded = budgetUsedPercentAfter != null && budgetUsedPercentAfter > 100

  let verdict: Verdict
  if (pulseAfterCents <= 0 || pulseNowCents <= 0) {
    verdict = 'not_now'
  } else if (pulseAfterCents > 0 && pulseAfterCents < pulseNowCents * 0.3) {
    verdict = 'tight'
  } else if (pulseAfterCents < pulseNowCents * 0.6 || budgetExceeded) {
    verdict = 'think_twice'
  } else {
    verdict = 'go_for_it'
  }

  return {
    verdict,
    amount: toDollars(amountCents),
    pulseNow: toDollars(pulseNowCents),
    pulseAfter: toDollars(pulseAfterCents),
    message: buildMessage(verdict, pulseAfterCents, budgetExceeded),
    details: {
      budgetCategoryName,
      budgetRemaining: budgetRemainingAfterCents == null ? null : toDollars(budgetRemainingAfterCents),
      budgetUsedPercent: budgetUsedPercentAfter == null ? null : Math.round(budgetUsedPercentAfter * 100) / 100,
      savingsGoalName,
      savingsGoalDaysDelayed,
      monthlyDiscretionarySpent: toDollars(monthlyDiscretionarySpentCents),
    },
  }
})
