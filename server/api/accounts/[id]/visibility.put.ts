import { and, eq } from 'drizzle-orm'
import { accounts, users } from '../../../database/schema'
import { useDB } from '../../../utils/db'

const VALID_VISIBILITY = ['shared', 'private', 'balance_only'] as const
type AccountVisibility = typeof VALID_VISIBILITY[number]

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const accountId = getRouterParam(event, 'id')
  const body = await readBody(event)
  const { visibility } = body ?? {}

  if (!accountId) {
    throw createError({ statusCode: 400, statusMessage: 'Account id is required' })
  }

  if (typeof visibility !== 'string' || !VALID_VISIBILITY.includes(visibility as AccountVisibility)) {
    throw createError({ statusCode: 400, statusMessage: `visibility must be one of: ${VALID_VISIBILITY.join(', ')}` })
  }
  const normalizedVisibility = visibility as AccountVisibility

  const db = useDB()
  const account = await db
    .select()
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .get()

  if (!account) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  }

  if (account.userId !== sessionUser.id) {
    throw createError({ statusCode: 403, statusMessage: 'Only the account owner can change visibility' })
  }

  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if ((normalizedVisibility === 'shared' || normalizedVisibility === 'balance_only') && !dbUser?.householdId) {
    throw createError({ statusCode: 400, statusMessage: 'Join a household before sharing an account' })
  }

  const updated = await db
    .update(accounts)
    .set({
      visibility: normalizedVisibility,
      householdId: normalizedVisibility === 'private' ? null : (dbUser?.householdId ?? null),
    })
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, sessionUser.id)))
    .returning()
    .get()
  if (!updated) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  }

  return {
    ...updated,
    balance: updated.balance / 100,
    peakBalance: updated.peakBalance != null ? updated.peakBalance / 100 : null,
    creditLimit: updated.creditLimit != null ? updated.creditLimit / 100 : null,
    interestRate: updated.interestRate != null ? updated.interestRate * 100 : null,
  }
})
