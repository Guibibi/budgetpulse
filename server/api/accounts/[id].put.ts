import { eq } from 'drizzle-orm'
import { accounts } from '../../database/schema'
import { useDB } from '../../utils/db'

const VALID_TYPES = ['checking', 'savings', 'credit_card'] as const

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

  const body = await readBody(event)
  const { name, type, balance, creditLimit, interestRate, visibility } = body ?? {}

  const updates: Partial<typeof accounts.$inferInsert> = {}
  let nextType = existing.type
  let nextBalanceCents = existing.balance

  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim() === '') {
      throw createError({ statusCode: 400, statusMessage: 'name must be a non-empty string' })
    }
    updates.name = name.trim()
  }

  if (type !== undefined) {
    if (!VALID_TYPES.includes(type)) {
      throw createError({
        statusCode: 400,
        statusMessage: `type must be one of: ${VALID_TYPES.join(', ')}`,
      })
    }
    updates.type = type
    nextType = type
  }

  if (balance !== undefined) {
    nextBalanceCents = Math.round(balance * 100)
    updates.balance = nextBalanceCents
  }

  if (creditLimit !== undefined) {
    updates.creditLimit = creditLimit != null ? Math.round(creditLimit * 100) : undefined
  }

  if (interestRate !== undefined) {
    updates.interestRate = interestRate != null ? interestRate / 100 : undefined
  }

  if (visibility !== undefined) {
    updates.visibility = visibility
  }

  if (nextType === 'credit_card') {
    const debtBalanceCents = nextBalanceCents < 0 ? Math.abs(nextBalanceCents) : 0
    updates.peakBalance = Math.max(existing.peakBalance ?? 0, debtBalanceCents)
  } else if (type !== undefined) {
    updates.peakBalance = null
  }

  const [updated] = await db.update(accounts).set(updates).where(eq(accounts.id, id)).returning()

  return {
    ...updated,
    balance: updated.balance / 100,
    peakBalance: updated.peakBalance != null ? updated.peakBalance / 100 : null,
    creditLimit: updated.creditLimit != null ? updated.creditLimit / 100 : null,
    interestRate: updated.interestRate != null ? updated.interestRate * 100 : null,
  }
})
