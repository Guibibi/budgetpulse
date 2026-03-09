import { eq, and } from 'drizzle-orm'
import { useDB } from '../../../utils/db'
import {
  transactions,
  accounts,
  categories,
  categorizationRules,
} from '../../../database/schema'

/**
 * Extract a suggested pattern from a transaction description.
 * Splits on common separators, takes the first 2 tokens, uppercased.
 * e.g. "UBER EATS TORONTO" → "UBER EATS"
 *      "SPOTIFY*1A2B3C" → "SPOTIFY"
 */
function suggestPattern(description: string): string {
  // Split on whitespace, asterisks, hyphens, slashes, dots, commas, underscores, pipes
  const tokens = description
    .trim()
    .split(/[\s*\-/.,_|]+/)
    .filter(t => t.length > 0)

  // Ignore noisy reference-like tokens (e.g. "1A2B3C"), while keeping normal words.
  const filteredTokens = tokens.filter((token, index) => index === 0 || !/\d/.test(token))
  const chosenTokens = (filteredTokens.length > 0 ? filteredTokens : tokens).slice(0, 2)

  return chosenTokens.join(' ').toUpperCase()
}

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const userId = session.user.id
  const db = useDB()

  const body = await readBody(event)
  const { transactionId, categoryId } = body ?? {}

  if (!transactionId || typeof transactionId !== 'string') {
    throw createError({ statusCode: 400, message: 'transactionId is required' })
  }

  if (!categoryId || typeof categoryId !== 'string') {
    throw createError({ statusCode: 400, message: 'categoryId is required' })
  }

  // Load the transaction — verify it belongs to the current user via account ownership
  const [txn] = await db
    .select({ id: transactions.id, description: transactions.description, accountUserId: accounts.userId })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .where(and(eq(transactions.id, transactionId), eq(accounts.userId, userId)))
    .limit(1)

  if (!txn) {
    throw createError({ statusCode: 404, message: 'Transaction not found or access denied' })
  }

  // Load category info
  const [category] = await db
    .select({ name: categories.name })
    .from(categories)
    .where(eq(categories.id, categoryId))
    .limit(1)

  if (!category) {
    throw createError({ statusCode: 404, message: 'Category not found' })
  }

  const pattern = suggestPattern(txn.description)

  // Check if a rule already exists for this pattern (case-insensitive)
  const allRules = await db
    .select()
    .from(categorizationRules)
    .where(eq(categorizationRules.userId, userId))

  const existingRule = allRules.find(
    r => r.pattern.toLowerCase() === pattern.toLowerCase(),
  )

  if (existingRule) {
    return {
      exists: true,
      rule: {
        id: existingRule.id,
        pattern: existingRule.pattern,
        categoryId: existingRule.categoryId,
        createdAt: existingRule.createdAt,
      },
    }
  }

  return {
    exists: false,
    suggestion: {
      pattern,
      categoryId,
      categoryName: category.name,
    },
  }
})
