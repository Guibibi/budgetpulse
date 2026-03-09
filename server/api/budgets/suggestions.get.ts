import { and, gte, inArray, isNotNull, lt } from 'drizzle-orm'
import { categories, transactions } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  centsToDollars,
  getBudgetScope,
  getMonthRange,
  listRecentMonths,
  roundToNearestFiveDollars,
} from '../../utils/budgets'

function differsSignificantly(currentBudgetCents: number, avgMonthlySpendCents: number): boolean {
  const delta = Math.abs(currentBudgetCents - avgMonthlySpendCents)
  const threshold = Math.max(500, Math.round(avgMonthlySpendCents * 0.1))
  return delta >= threshold
}

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const db = useDB()
  const scope = await getBudgetScope(db, session.user.id)

  const categoryRows = await db
    .select({
      id: categories.id,
      name: categories.name,
      budgetAmount: categories.budgetAmount,
    })
    .from(categories)
    .where(scope.categoryWhere)

  if (scope.accountIds.length === 0 || categoryRows.length === 0) {
    return { suggestions: [] }
  }

  const months = listRecentMonths(3)
  const { startDate } = getMonthRange(months[0]!)
  const { endDate } = getMonthRange(months[months.length - 1]!)

  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      amount: transactions.amount,
      date: transactions.date,
    })
    .from(transactions)
    .where(
      and(
        inArray(transactions.accountId, scope.accountIds),
        isNotNull(transactions.categoryId),
        gte(transactions.date, startDate),
        lt(transactions.date, endDate),
        lt(transactions.amount, 0),
      ),
    )

  const monthlySpendByCategory = new Map<string, Map<string, number>>()
  for (const row of rows) {
    const categoryId = row.categoryId
    if (!categoryId) continue

    const month = row.date.slice(0, 7)
    const byMonth = monthlySpendByCategory.get(categoryId) ?? new Map<string, number>()
    byMonth.set(month, (byMonth.get(month) ?? 0) + Math.abs(row.amount))
    monthlySpendByCategory.set(categoryId, byMonth)
  }

  const suggestions = categoryRows
    .map((category) => {
      const monthSpendMap = monthlySpendByCategory.get(category.id)
      if (!monthSpendMap) return null

      const monthlyValues = months
        .map(month => monthSpendMap.get(month) ?? 0)
        .filter(value => value > 0)

      const monthsOfData = monthlyValues.length
      if (monthsOfData < 1) return null

      const totalCents = monthlyValues.reduce((sum, value) => sum + value, 0)
      const avgMonthlySpendCents = Math.round(totalCents / monthsOfData)
      const realisticBudgetCents = roundToNearestFiveDollars(avgMonthlySpendCents)
      const stretchBudgetCents = roundToNearestFiveDollars(Math.round(realisticBudgetCents * 0.9))

      const shouldInclude = category.budgetAmount === 0
        || differsSignificantly(category.budgetAmount, avgMonthlySpendCents)

      if (!shouldInclude) return null

      return {
        categoryId: category.id,
        categoryName: category.name,
        avgMonthlySpend: centsToDollars(avgMonthlySpendCents),
        realisticBudget: centsToDollars(realisticBudgetCents),
        stretchBudget: centsToDollars(stretchBudgetCents),
        currentBudget: centsToDollars(category.budgetAmount),
        monthsOfData,
      }
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort((a, b) => b.avgMonthlySpend - a.avgMonthlySpend)

  return { suggestions }
})
