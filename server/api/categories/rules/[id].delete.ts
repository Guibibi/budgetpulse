import { eq, and } from 'drizzle-orm'
import { useDB } from '../../../utils/db'
import { categorizationRules } from '../../../database/schema'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const userId = session.user.id
  const id = getRouterParam(event, 'id')
  const db = useDB()

  if (!id) {
    throw createError({ statusCode: 400, message: 'Rule id is required' })
  }

  // Validate rule exists and belongs to current user
  const [rule] = await db
    .select()
    .from(categorizationRules)
    .where(and(eq(categorizationRules.id, id), eq(categorizationRules.userId, userId)))
    .limit(1)

  if (!rule) {
    throw createError({ statusCode: 404, message: 'Rule not found or access denied' })
  }

  await db
    .delete(categorizationRules)
    .where(eq(categorizationRules.id, id))

  return { success: true }
})
