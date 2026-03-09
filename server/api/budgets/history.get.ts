import { and, gte, inArray, isNotNull, lt } from 'drizzle-orm'
import { categories, transactions } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  centsToDollars,
  getBudgetScope,
  getMonthRange,
  listRecentMonths,
  parseMonthsCount,
} from '../../utils/budgets'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const db = useDB()
  const query = getQuery(event)
  const monthCount = parseMonthsCount(query.months, 6, 12)

  const scope = await getBudgetScope(db, session.user.id)
  const months = listRecentMonths(monthCount)

  const categoryRows = await db
    .select({ budgetAmount: categories.budgetAmount })
    .from(categories)
    .where(scope.categoryWhere)

  const totalBudgetedCents = categoryRows.reduce((sum, row) => sum + row.budgetAmount, 0)

  if (scope.accountIds.length === 0) {
    return {
      months: months.map(month => ({
        month,
        totalBudgeted: centsToDollars(totalBudgetedCents),
        totalSpent: 0,
      })),
    }
  }

  const { startDate } = getMonthRange(months[0]!)
  const { endDate } = getMonthRange(months[months.length - 1]!)

  const rows = await db
    .select({
      date: transactions.date,
      amount: transactions.amount,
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

  const spentByMonth = new Map<string, number>()
  for (const row of rows) {
    const rowMonth = row.date.slice(0, 7)
    spentByMonth.set(rowMonth, (spentByMonth.get(rowMonth) ?? 0) + Math.abs(row.amount))
  }

  return {
    months: months.map(month => ({
      month,
      totalBudgeted: centsToDollars(totalBudgetedCents),
      totalSpent: centsToDollars(spentByMonth.get(month) ?? 0),
    })),
  }
})
