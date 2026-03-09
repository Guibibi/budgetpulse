import { eq } from 'drizzle-orm'
import { accounts, recurringExpenses, subscriptions, transactions } from '../../database/schema'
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

  db.transaction((tx) => {
    tx
      .delete(transactions)
      .where(eq(transactions.accountId, id))
      .run()

    tx
      .delete(recurringExpenses)
      .where(eq(recurringExpenses.accountId, id))
      .run()

    tx
      .update(subscriptions)
      .set({ accountId: null })
      .where(eq(subscriptions.accountId, id))
      .run()

    tx
      .delete(accounts)
      .where(eq(accounts.id, id))
      .run()
  })

  return { ok: true }
})
