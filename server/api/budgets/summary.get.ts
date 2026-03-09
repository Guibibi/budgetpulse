import { and, gte, inArray, lt } from 'drizzle-orm'
import { categories, transactions } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  centsToDollars,
  getBudgetScope,
  getMonthRange,
  parseMonthParam,
} from '../../utils/budgets'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const db = useDB()

  const month = parseMonthParam(getQuery(event).month)
  const { startDate, endDate } = getMonthRange(month)
  const scope = await getBudgetScope(db, session.user.id)

  const categoryRows = await db
    .select({
      id: categories.id,
      name: categories.name,
      icon: categories.icon,
      color: categories.color,
      isEssential: categories.isEssential,
      budgetAmount: categories.budgetAmount,
    })
    .from(categories)
    .where(scope.categoryWhere)
    .orderBy(categories.name)

  const expenseRows = scope.accountIds.length > 0
    ? await db
        .select({
          categoryId: transactions.categoryId,
          amount: transactions.amount,
        })
        .from(transactions)
        .where(
          and(
            inArray(transactions.accountId, scope.accountIds),
            gte(transactions.date, startDate),
            lt(transactions.date, endDate),
            lt(transactions.amount, 0),
          ),
        )
    : []

  const spendingByCategory = new Map<string, { spentCents: number, transactionCount: number }>()
  let uncategorizedSpentCents = 0
  let uncategorizedCount = 0

  for (const row of expenseRows) {
    const spendingCents = Math.abs(row.amount)
    if (!row.categoryId) {
      uncategorizedSpentCents += spendingCents
      uncategorizedCount += 1
      continue
    }

    const existing = spendingByCategory.get(row.categoryId)
    if (existing) {
      existing.spentCents += spendingCents
      existing.transactionCount += 1
      continue
    }

    spendingByCategory.set(row.categoryId, {
      spentCents: spendingCents,
      transactionCount: 1,
    })
  }

  const categoriesSummary = categoryRows.map((category) => {
    const spending = spendingByCategory.get(category.id)
    const spentCents = spending?.spentCents ?? 0
    const transactionCount = spending?.transactionCount ?? 0
    const remainingCents = category.budgetAmount - spentCents
    const percentUsed = category.budgetAmount > 0
      ? (spentCents / category.budgetAmount) * 100
      : 0

    return {
      id: category.id,
      name: category.name,
      icon: category.icon,
      color: category.color,
      isEssential: category.isEssential,
      budgetAmount: centsToDollars(category.budgetAmount),
      spent: centsToDollars(spentCents),
      remaining: centsToDollars(remainingCents),
      percentUsed,
      transactionCount,
    }
  })

  const totalBudgetedCents = categoryRows.reduce((sum, category) => sum + category.budgetAmount, 0)
  const totalSpentCents = [...spendingByCategory.values()].reduce((sum, category) => sum + category.spentCents, 0)

  return {
    month,
    totalBudgeted: centsToDollars(totalBudgetedCents),
    totalSpent: centsToDollars(totalSpentCents),
    totalUncategorized: centsToDollars(uncategorizedSpentCents),
    uncategorizedCount,
    categories: categoriesSummary,
  }
})
