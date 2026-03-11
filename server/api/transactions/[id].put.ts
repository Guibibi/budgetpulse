import { eq } from 'drizzle-orm'
import { accounts, transactions } from '../../database/schema'
import { requireAssignableCategory } from '../../utils/categories'
import { useDB } from '../../utils/db'
import { canAccessAccount } from '../../utils/household'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Transaction id is required' })
  }

  const db = useDB()

  // Verify transaction exists and belongs to user
  const existing = await db.select().from(transactions).where(eq(transactions.id, id)).get()
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Transaction not found' })
  }

  const account = await db.select().from(accounts).where(eq(accounts.id, existing.accountId)).get()
  if (!account) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  }
  const access = await canAccessAccount(db, sessionUser.id, account.id)
  if (!access.canViewTransactions) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const body = await readBody(event)
  const { amount, description, date, categoryId, isRecurring, isPending, note, isVerified } = body ?? {}

  const updates: Partial<typeof transactions.$inferInsert> = {}

  if (amount !== undefined) {
    if (typeof amount !== 'number' || amount === 0) {
      throw createError({ statusCode: 400, statusMessage: 'amount must be a non-zero number' })
    }
    const newAmountCents = Math.round(amount * 100)
    updates.amount = newAmountCents

    // Reverse old amount, apply new amount
    const newBalance = account.balance - existing.amount + newAmountCents
    await db.update(accounts).set({ balance: newBalance }).where(eq(accounts.id, account.id))
  }

  if (description !== undefined) {
    if (typeof description !== 'string' || description.trim() === '') {
      throw createError({ statusCode: 400, statusMessage: 'description must be a non-empty string' })
    }
    updates.description = description.trim()
  }

  if (date !== undefined) {
    if (typeof date !== 'string' || date.trim() === '') {
      throw createError({ statusCode: 400, statusMessage: 'date must be a non-empty string' })
    }
    updates.date = date.trim()
  }

  if (categoryId !== undefined) {
    if (categoryId === null || categoryId === '') {
      updates.categoryId = null
    } else if (typeof categoryId === 'string') {
      const category = await requireAssignableCategory(db, sessionUser.id, categoryId)
      updates.categoryId = category.id
    } else {
      throw createError({ statusCode: 400, statusMessage: 'categoryId must be a valid id or null' })
    }
  }

  if (isRecurring !== undefined) {
    updates.isRecurring = isRecurring
  }

  if (isPending !== undefined) {
    updates.isPending = isPending
  }

  if (note !== undefined) {
    updates.note = typeof note === 'string' ? note.trim() || null : null
  }

  if (isVerified !== undefined) {
    updates.isVerified = Boolean(isVerified)
  }

  const updated = await db
    .update(transactions)
    .set(updates)
    .where(eq(transactions.id, id))
    .returning()
    .get()
  if (!updated) {
    throw createError({ statusCode: 404, statusMessage: 'Transaction not found' })
  }

  return {
    ...updated,
    amount: updated.amount / 100,
  }
})
