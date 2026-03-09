import { randomUUID } from 'node:crypto'
import { eq, and, inArray, isNull, or } from 'drizzle-orm'
import { useDB } from '../../utils/db'
import { categorizationRules, categories, transactions, accounts } from '../../database/schema'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const userId = session.user.id
  const db = useDB()

  const body = await readBody(event)
  const { pattern, categoryId, applyRetroactive } = body ?? {}

  if (!pattern || typeof pattern !== 'string' || !pattern.trim()) {
    throw createError({ statusCode: 400, message: 'pattern is required' })
  }

  if (!categoryId || typeof categoryId !== 'string' || !categoryId.trim()) {
    throw createError({ statusCode: 400, message: 'categoryId is required' })
  }

  // Validate that the category exists and belongs to the user (or is a system category with null userId)
  const [category] = await db
    .select()
    .from(categories)
    .where(
      and(
        eq(categories.id, categoryId),
        or(eq(categories.userId, userId), isNull(categories.userId)),
      ),
    )
    .limit(1)

  if (!category) {
    throw createError({ statusCode: 404, message: 'Category not found or access denied' })
  }

  const newRule = {
    id: randomUUID(),
    userId,
    pattern: pattern.trim(),
    categoryId,
    createdAt: new Date().toISOString(),
  }

  await db.insert(categorizationRules).values(newRule)

  let appliedCount = 0

  if (applyRetroactive === true) {
    const normalizedPattern = pattern.trim().toLowerCase()

    const uncategorized = await db
      .select({ id: transactions.id, description: transactions.description })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(and(eq(accounts.userId, userId), isNull(transactions.categoryId)))

    const matchingIds = uncategorized
      .filter(row => row.description.toLowerCase().includes(normalizedPattern))
      .map(row => row.id)

    if (matchingIds.length > 0) {
      await db
        .update(transactions)
        .set({ categoryId })
        .where(inArray(transactions.id, matchingIds))

      appliedCount = matchingIds.length
    }
  }

  return {
    ...newRule,
    appliedCount,
  }
})
