import { eq } from 'drizzle-orm'
import { useDB } from './db'
import { categorizationRules } from '../database/schema'

export type { CategorizationRule } from '../database/schema'
import type { CategorizationRule } from '../database/schema'

/**
 * Load all categorization rules for a given user from the database.
 */
export async function loadRules(userId: string): Promise<CategorizationRule[]> {
  const db = useDB()
  return db
    .select()
    .from(categorizationRules)
    .where(eq(categorizationRules.userId, userId))
}

/**
 * Categorize a transaction description by matching against user's rules.
 * Returns the first matching categoryId, or null if no match.
 *
 * @param description  Transaction description to match
 * @param userId       User whose rules to load (ignored when rules are pre-loaded)
 * @param rules        Optional pre-loaded rules (avoids repeated DB queries in batch use)
 */
export async function categorize(
  description: string,
  userId: string,
  rules?: CategorizationRule[],
): Promise<string | null> {
  const allRules = rules ?? (await loadRules(userId))
  const lower = description.toLowerCase()

  for (const rule of allRules) {
    if (lower.includes(rule.pattern.toLowerCase())) {
      return rule.categoryId
    }
  }

  return null
}
