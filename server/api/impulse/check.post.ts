import { and, asc, eq, isNotNull, lt, ne } from 'drizzle-orm'
import { lmCategoriesCache, savingsBuckets } from '../../database/schema'
import { useDB } from '../../utils/db'
import { LMConnectionMissingError, getConnectedLunchMoneyClient } from '../../utils/lm-cache'
import { decimalToCents } from '../../utils/lunchmoney'
import { calculatePulse } from '../../utils/pulse'

type Verdict = 'go_for_it' | 'think_twice' | 'tight' | 'not_now'

function toDollars(cents: number) {
  return Math.round(cents) / 100
}

function formatDollars(cents: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(toDollars(cents))
}

function monthRange(date = new Date()) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))

  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  }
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
  const rawCategoryId = body?.categoryId

  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'amount must be a positive number' })
  }

  if (description != null && typeof description !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'description must be a string' })
  }

  const categoryId = rawCategoryId == null || rawCategoryId === ''
    ? null
    : typeof rawCategoryId === 'number'
      ? Math.trunc(rawCategoryId)
      : typeof rawCategoryId === 'string'
        ? Number(rawCategoryId)
        : Number.NaN

  if (categoryId != null && (!Number.isInteger(categoryId) || categoryId <= 0)) {
    throw createError({ statusCode: 400, statusMessage: 'categoryId must be a positive integer' })
  }

  const db = useDB()

  let client
  try {
    const connected = await getConnectedLunchMoneyClient(db, sessionUser.id)
    client = connected.client
  } catch (error) {
    if (error instanceof LMConnectionMissingError) {
      throw createError({ statusCode: 400, statusMessage: 'Connect Lunch Money in Settings before using Impulse Check' })
    }

    throw error
  }

  const pulseResult = await calculatePulse(db, sessionUser.id)

  const amountCents = Math.round(amount * 100)
  const pulseNowCents = pulseResult.pulse
  const pulseAfterCents = pulseNowCents - amountCents

  let budgetCategoryName: string | null = null
  let budgetRemainingAfterCents: number | null = null
  let budgetUsedPercentAfter: number | null = null

  let monthlyDiscretionarySpentCents = 0

  try {
    const { startDate, endDate } = monthRange()

    const [summary, categoryRows, monthTransactions] = await Promise.all([
      client.getBudgetSummary(startDate, endDate),
      db
        .select({
          id: lmCategoriesCache.lmCategoryId,
          name: lmCategoriesCache.name,
          isIncome: lmCategoriesCache.isIncome,
        })
        .from(lmCategoriesCache)
        .where(eq(lmCategoriesCache.userId, sessionUser.id)),
      client.getTransactions({
        startDate,
        endDate,
        includePending: false,
        limit: 1000,
      }),
    ])

    const categoryById = new Map(categoryRows.map(category => [category.id, category]))

    monthlyDiscretionarySpentCents = monthTransactions.reduce((sum, tx) => {
      const cents = decimalToCents(tx.amount)
      if (cents <= 0) return sum

      if (tx.category_id != null) {
        const category = categoryById.get(tx.category_id)
        if (category?.isIncome) return sum
      }

      return sum + cents
    }, 0)

    if (categoryId != null) {
      const summaryCategory = summary.categories.find(category => category.category_id === categoryId)
      const categoryMeta = categoryById.get(categoryId)
      if (summaryCategory && categoryMeta) {
        const budgeted = Math.max(0, decimalToCents(summaryCategory.totals.budgeted ?? 0))
        const spent = Math.max(0, decimalToCents((summaryCategory.totals.other_activity ?? 0) + (summaryCategory.totals.recurring_activity ?? 0)))

        budgetCategoryName = categoryMeta.name
        budgetRemainingAfterCents = budgeted - spent - amountCents
        budgetUsedPercentAfter = budgeted > 0
          ? ((spent + amountCents) / budgeted) * 100
          : 0
      }
    }
  } catch {
    monthlyDiscretionarySpentCents = 0
  }

  const nearestGoal = await db
    .select({
      name: savingsBuckets.name,
      monthlyContribution: savingsBuckets.monthlyContribution,
    })
    .from(savingsBuckets)
    .where(
      and(
        eq(savingsBuckets.userId, sessionUser.id),
        ne(savingsBuckets.status, 'completed'),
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
