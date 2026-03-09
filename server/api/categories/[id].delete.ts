import { eq } from 'drizzle-orm'
import { categories, transactions, users } from '../../database/schema'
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

  const dbUser = await db
    .select({ householdId: users.householdId, role: users.role })
    .from(users)
    .where(eq(users.id, session.user.id))
    .get()

  const canDeleteOwn = existing.userId === session.user.id
  const canDeleteShared =
    !!existing.householdId &&
    existing.householdId === dbUser?.householdId &&
    dbUser?.role === 'owner'

  if (!canDeleteOwn && !canDeleteShared) {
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
