import { eq, and, like, gte, lte, desc, count, inArray, isNull } from 'drizzle-orm'
import { accounts, transactions, categories } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const query = getQuery(event)
  const page = Math.max(1, parseInt(String(query.page ?? '1'), 10))
  const limit = Math.min(200, Math.max(1, parseInt(String(query.limit ?? '50'), 10)))
  const offset = (page - 1) * limit
  const { accountId, categoryId, startDate, endDate, search } = query

  const db = useDB()

  // Fetch user's account IDs
  const userAccounts = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.userId, sessionUser.id))

  const userAccountIds = userAccounts.map((a) => a.id)

  if (userAccountIds.length === 0) {
    return { transactions: [], total: 0, page, totalPages: 0 }
  }

  // Build where conditions
  const conditions = [inArray(transactions.accountId, userAccountIds)]

  if (accountId && typeof accountId === 'string') {
    if (!userAccountIds.includes(accountId)) {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    conditions.push(eq(transactions.accountId, accountId))
  }

  if (categoryId && typeof categoryId === 'string') {
    if (categoryId === 'uncategorized') {
      conditions.push(isNull(transactions.categoryId))
    } else {
      conditions.push(eq(transactions.categoryId, categoryId))
    }
  }

  if (startDate && typeof startDate === 'string') {
    conditions.push(gte(transactions.date, startDate))
  }

  if (endDate && typeof endDate === 'string') {
    conditions.push(lte(transactions.date, endDate))
  }

  if (search && typeof search === 'string' && search.trim() !== '') {
    conditions.push(like(transactions.description, `%${search.trim()}%`))
  }

  const whereClause = and(...conditions)

  // Count total
  const [{ count: total }] = await db
    .select({ count: count() })
    .from(transactions)
    .where(whereClause)

  // Fetch page
  const rows = await db
    .select()
    .from(transactions)
    .where(whereClause)
    .orderBy(desc(transactions.date), desc(transactions.createdAt))
    .limit(limit)
    .offset(offset)

  if (rows.length === 0) {
    return { transactions: [], total, page, totalPages: Math.ceil(total / limit) }
  }

  // Enrich with account name and category name
  const accountIdSet = [...new Set(rows.map((r) => r.accountId))]
  const categoryIdSet = [...new Set(rows.map((r) => r.categoryId).filter((id): id is string => id != null))]

  const accountRows = await db
    .select({ id: accounts.id, name: accounts.name })
    .from(accounts)
    .where(inArray(accounts.id, accountIdSet))

  const categoryRows =
    categoryIdSet.length > 0
      ? await db
          .select({ id: categories.id, name: categories.name })
          .from(categories)
          .where(inArray(categories.id, categoryIdSet))
      : []

  const accountMap = new Map(accountRows.map((a) => [a.id, a.name]))
  const categoryMap = new Map(categoryRows.map((c) => [c.id, c.name]))

  const enriched = rows.map((tx) => ({
    ...tx,
    amount: tx.amount / 100,
    accountName: accountMap.get(tx.accountId) ?? null,
    categoryName: tx.categoryId ? (categoryMap.get(tx.categoryId) ?? null) : null,
  }))

  return {
    transactions: enriched,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  }
})
