import { and, count, desc, eq, gte, inArray, isNull, like, lte, ne, or } from 'drizzle-orm'
import { accounts, categories, transactions, users } from '../../database/schema'
import { useDB } from '../../utils/db'

type ScopeFilter = 'all' | 'shared' | 'personal'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const query = getQuery(event)
  const page = Math.max(1, parseInt(String(query.page ?? '1'), 10))
  const limit = Math.min(200, Math.max(1, parseInt(String(query.limit ?? '50'), 10)))
  const offset = (page - 1) * limit
  const { accountId, categoryId, startDate, endDate, search } = query
  const scope = (typeof query.scope === 'string' ? query.scope : 'all') as ScopeFilter

  if (!['all', 'shared', 'personal'].includes(scope)) {
    throw createError({ statusCode: 400, statusMessage: 'scope must be one of: all, shared, personal' })
  }

  const db = useDB()
  const dbUser = await db
    .select({ id: users.id, householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (!dbUser) {
    throw createError({ statusCode: 401, statusMessage: 'User not found' })
  }

  const accountRows = dbUser.householdId
    ? await db
        .select({
          id: accounts.id,
          userId: accounts.userId,
          visibility: accounts.visibility,
          householdId: accounts.householdId,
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
          householdId: accounts.householdId,
        })
        .from(accounts)
        .where(eq(accounts.userId, sessionUser.id))

  const transactionVisibleAccounts = accountRows
    .filter(account => account.userId === sessionUser.id || account.visibility !== 'balance_only')
    .map(account => account.id)

  if (transactionVisibleAccounts.length === 0) {
    return { transactions: [], total: 0, page, totalPages: 0 }
  }

  const sharedAccountIds = accountRows
    .filter(account => account.householdId === dbUser.householdId && account.visibility !== 'private')
    .map(account => account.id)
  const personalAccountIds = accountRows
    .filter(account => !(account.householdId === dbUser.householdId && account.visibility !== 'private'))
    .map(account => account.id)

  const conditions = [inArray(transactions.accountId, transactionVisibleAccounts)]

  if (scope === 'shared') {
    if (sharedAccountIds.length === 0) {
      return { transactions: [], total: 0, page, totalPages: 0 }
    }
    conditions.push(inArray(transactions.accountId, sharedAccountIds))
  } else if (scope === 'personal') {
    if (personalAccountIds.length === 0) {
      return { transactions: [], total: 0, page, totalPages: 0 }
    }
    conditions.push(inArray(transactions.accountId, personalAccountIds))
  }

  if (accountId && typeof accountId === 'string') {
    if (!transactionVisibleAccounts.includes(accountId)) {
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
    const term = `%${search.trim()}%`
    conditions.push(or(like(transactions.description, term), like(transactions.note, term))!)
  }

  const whereClause = and(...conditions)

  const totalRow = await db
    .select({ count: count() })
    .from(transactions)
    .where(whereClause)
    .get()
  const total = totalRow?.count ?? 0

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

  const accountIdSet = [...new Set(rows.map(row => row.accountId))]
  const categoryIdSet = [...new Set(rows.map(row => row.categoryId).filter((id): id is string => id != null))]
  const assignedToSet = [...new Set(rows.map(row => row.assignedTo).filter((id): id is string => id != null))]

  const accountMeta = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      visibility: accounts.visibility,
      ownerId: accounts.userId,
      ownerName: users.name,
    })
    .from(accounts)
    .leftJoin(users, eq(users.id, accounts.userId))
    .where(inArray(accounts.id, accountIdSet))

  const categoryRows = categoryIdSet.length > 0
    ? await db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(inArray(categories.id, categoryIdSet))
    : []

  const assignedRows = assignedToSet.length > 0
    ? await db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(inArray(users.id, assignedToSet))
    : []

  const accountMap = new Map(accountMeta.map(row => [row.id, row]))
  const categoryMap = new Map(categoryRows.map(row => [row.id, row.name]))
  const assignedMap = new Map(assignedRows.map(row => [row.id, row.name]))

  const enriched = rows.map((tx) => {
    const account = accountMap.get(tx.accountId)
    const isOwnAccount = account?.ownerId === sessionUser.id
    const isSharedAccount = account?.visibility === 'shared' || account?.visibility === 'balance_only'

    return {
      ...tx,
      amount: tx.amount / 100,
      accountName: account?.name ?? null,
      accountOwnerName: account?.ownerName ?? null,
      accountVisibility: account?.visibility ?? null,
      isOwnAccount,
      isSharedAccount,
      categoryName: tx.categoryId ? (categoryMap.get(tx.categoryId) ?? null) : null,
      assignedToName: tx.assignedTo ? (assignedMap.get(tx.assignedTo) ?? null) : null,
      splitType: tx.splitType,
    }
  })

  return {
    transactions: enriched,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  }
})
