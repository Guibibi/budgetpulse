import { nanoid } from 'nanoid'
import { eq } from 'drizzle-orm'
import { accounts, transactions } from '../../database/schema'
import { requireAssignableCategory } from '../../utils/categories'
import { useDB } from '../../utils/db'
import { canAccessAccount } from '../../utils/household'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const body = await readBody(event)
  const { accountId, amount, description, date, categoryId, isRecurring, isPending, note } = body ?? {}

  if (!accountId || typeof accountId !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'accountId is required' })
  }

  if (amount === undefined || amount === null || typeof amount !== 'number' || amount === 0) {
    throw createError({ statusCode: 400, statusMessage: 'amount must be a non-zero number' })
  }

  if (!description || typeof description !== 'string' || description.trim() === '') {
    throw createError({ statusCode: 400, statusMessage: 'description is required' })
  }

  if (!date || typeof date !== 'string' || date.trim() === '') {
    throw createError({ statusCode: 400, statusMessage: 'date is required' })
  }

  const db = useDB()

  // Verify account is transaction-accessible for the user.
  const account = await db.select().from(accounts).where(eq(accounts.id, accountId)).get()
  if (!account) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  }
  const access = await canAccessAccount(db, sessionUser.id, accountId)
  if (!access.canViewTransactions) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const amountCents = Math.round(amount * 100)
  const newBalance = account.balance + amountCents
  let normalizedCategoryId: string | null = null

  if (categoryId !== undefined && categoryId !== null && categoryId !== '') {
    if (typeof categoryId !== 'string') {
      throw createError({ statusCode: 400, statusMessage: 'categoryId must be a valid id or null' })
    }

    const category = await requireAssignableCategory(db, sessionUser.id, categoryId)
    normalizedCategoryId = category.id
  }

  const now = new Date().toISOString()

  // Update account balance and insert transaction atomically
  await db.update(accounts).set({ balance: newBalance }).where(eq(accounts.id, accountId))

  const created = await db
    .insert(transactions)
    .values({
      id: nanoid(),
      accountId,
      categoryId: normalizedCategoryId,
      amount: amountCents,
      description: description.trim(),
      date: date.trim(),
      note: typeof note === 'string' ? note.trim() || null : null,
      isRecurring: isRecurring ?? false,
      isPending: isPending ?? false,
      createdAt: now,
    })
    .returning()
    .get()
  if (!created) {
    throw createError({ statusCode: 500, statusMessage: 'Failed to create transaction' })
  }

  return {
    ...created,
    amount: created.amount / 100,
  }
})
