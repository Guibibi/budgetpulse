import { eq, and } from 'drizzle-orm'
import { accounts } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const body = await readBody(event)
  const { accountId, simplefinAccountId } = body ?? {}

  const hasAccountId = typeof accountId === 'string' && accountId.length > 0
  const hasSimplefinAccountId = typeof simplefinAccountId === 'string' && simplefinAccountId.length > 0

  if (!hasAccountId && !hasSimplefinAccountId) {
    throw createError({ statusCode: 400, statusMessage: 'accountId or simplefinAccountId is required' })
  }

  const db = useDB()

  const targetAccount = await db
    .select()
    .from(accounts)
    .where(
      hasAccountId
        ? and(eq(accounts.id, accountId), eq(accounts.userId, sessionUser.id))
        : and(eq(accounts.simplefinId, simplefinAccountId as string), eq(accounts.userId, sessionUser.id)),
    )
    .get()

  if (!targetAccount) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  }

  await db
    .update(accounts)
    .set({ simplefinId: null })
    .where(eq(accounts.id, targetAccount.id))

  return {
    success: true,
    accountId: targetAccount.id,
    simplefinAccountId: targetAccount.simplefinId ?? null,
  }
})
