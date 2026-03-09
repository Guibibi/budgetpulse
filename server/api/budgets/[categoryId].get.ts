import { and, desc, eq, gte, inArray, lt } from 'drizzle-orm'
import { accounts, categories, transactions } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  centsToDollars,
  getBudgetScope,
  getMonthRange,
  parseMonthParam,
} from '../../utils/budgets'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const categoryId = getRouterParam(event, 'categoryId')
  if (!categoryId) {
    throw createError({ statusCode: 400, statusMessage: 'categoryId is required' })
  }

  const db = useDB()
  const month = parseMonthParam(getQuery(event).month)
  const { startDate, endDate } = getMonthRange(month)
  const scope = await getBudgetScope(db, session.user.id)

  const category = await db
    .select({
      id: categories.id,
      name: categories.name,
      icon: categories.icon,
      color: categories.color,
      budgetAmount: categories.budgetAmount,
      isEssential: categories.isEssential,
    })
    .from(categories)
    .where(and(eq(categories.id, categoryId), scope.categoryWhere))
    .get()

  if (!category) {
    throw createError({ statusCode: 404, statusMessage: 'Category not found' })
  }

  if (scope.accountIds.length === 0) {
    return {
      category: {
        ...category,
        budgetAmount: centsToDollars(category.budgetAmount),
      },
      month,
      spent: 0,
      remaining: centsToDollars(category.budgetAmount),
      percentUsed: 0,
      transactions: [],
    }
  }

  const rows = await db
    .select({
      id: transactions.id,
      description: transactions.description,
      amount: transactions.amount,
      date: transactions.date,
      accountName: accounts.name,
      isPending: transactions.isPending,
      simplefinId: transactions.simplefinId,
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .where(
      and(
        eq(transactions.categoryId, categoryId),
        inArray(transactions.accountId, scope.accountIds),
        gte(transactions.date, startDate),
        lt(transactions.date, endDate),
        lt(transactions.amount, 0),
      ),
    )
    .orderBy(desc(transactions.date), desc(transactions.createdAt))

  const spentCents = rows.reduce((sum, row) => sum + Math.abs(row.amount), 0)
  const remainingCents = category.budgetAmount - spentCents
  const percentUsed = category.budgetAmount > 0
    ? (spentCents / category.budgetAmount) * 100
    : 0

  return {
    category: {
      ...category,
      budgetAmount: centsToDollars(category.budgetAmount),
    },
    month,
    spent: centsToDollars(spentCents),
    remaining: centsToDollars(remainingCents),
    percentUsed,
    transactions: rows.map(row => ({
      id: row.id,
      description: row.description,
      amount: centsToDollars(Math.abs(row.amount)),
      date: row.date,
      accountName: row.accountName,
      isPending: row.isPending,
      isSimplefinSynced: row.simplefinId != null,
    })),
  }
})
