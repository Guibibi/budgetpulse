import { eq, count } from 'drizzle-orm'
import { accounts, transactions } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Account id is required' })
  }

  const db = useDB()

  const existing = await db.select().from(accounts).where(eq(accounts.id, id)).get()
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  }
  if (existing.userId !== sessionUser.id) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const [{ count: txCount }] = await db
    .select({ count: count() })
    .from(transactions)
    .where(eq(transactions.accountId, id))

  if (txCount > 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Cannot delete account with existing transactions',
    })
  }

  await db.delete(accounts).where(eq(accounts.id, id))

  return { ok: true }
})
