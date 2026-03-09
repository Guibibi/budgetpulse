import { eq } from 'drizzle-orm'
import { accounts, transactions } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Transaction id is required' })
  }

  const db = useDB()

  const existing = await db.select().from(transactions).where(eq(transactions.id, id)).get()
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Transaction not found' })
  }

  const account = await db.select().from(accounts).where(eq(accounts.id, existing.accountId)).get()
  if (!account) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  }
  if (account.userId !== sessionUser.id) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  // Reverse the transaction amount from account balance
  const newBalance = account.balance - existing.amount
  await db.update(accounts).set({ balance: newBalance }).where(eq(accounts.id, account.id))

  await db.delete(transactions).where(eq(transactions.id, id))

  return { ok: true }
})
