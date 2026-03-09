import { eq } from 'drizzle-orm'
import { categories, transactions } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const id = getRouterParam(event, 'id')!

  const db = useDB()

  const existing = await db
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .get()

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Category not found' })
  }

  if (existing.userId !== session.user.id) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  // Null out categoryId on affected transactions before deleting
  await db
    .update(transactions)
    .set({ categoryId: null })
    .where(eq(transactions.categoryId, id))

  await db.delete(categories).where(eq(categories.id, id))

  return { ok: true }
})
