import { eq } from 'drizzle-orm'
import { accounts, transactions, users } from '../../../database/schema'
import { useDB } from '../../../utils/db'
import { canAccessAccount } from '../../../utils/household'

type SplitType = 'equal' | 'custom' | 'mine' | 'theirs'
const VALID_SPLITS: SplitType[] = ['equal', 'custom', 'mine', 'theirs']

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const transactionId = getRouterParam(event, 'id')
  const body = await readBody(event)
  const splitType = body?.splitType as SplitType | undefined

  if (!transactionId) {
    throw createError({ statusCode: 400, statusMessage: 'Transaction id is required' })
  }

  if (!splitType || !VALID_SPLITS.includes(splitType)) {
    throw createError({ statusCode: 400, statusMessage: `splitType must be one of: ${VALID_SPLITS.join(', ')}` })
  }

  const db = useDB()
  const tx = await db
    .select()
    .from(transactions)
    .where(eq(transactions.id, transactionId))
    .get()

  if (!tx) {
    throw createError({ statusCode: 404, statusMessage: 'Transaction not found' })
  }

  const account = await db
    .select({
      id: accounts.id,
      visibility: accounts.visibility,
      householdId: accounts.householdId,
    })
    .from(accounts)
    .where(eq(accounts.id, tx.accountId))
    .get()

  if (!account) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  }

  const access = await canAccessAccount(db, sessionUser.id, account.id)
  if (!access.canViewTransactions) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  if (account.visibility === 'private' || !account.householdId) {
    throw createError({ statusCode: 400, statusMessage: 'Split assignment is only available for shared accounts' })
  }

  let assignedTo: string | null = null
  if (splitType === 'mine') {
    assignedTo = sessionUser.id
  }

  if (splitType === 'theirs') {
    const members = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.householdId, account.householdId))

    const partner = members.find(member => member.id !== sessionUser.id)
    if (!partner) {
      throw createError({ statusCode: 400, statusMessage: 'No partner is available for this household' })
    }
    assignedTo = partner.id
  }

  const updated = await db
    .update(transactions)
    .set({ splitType, assignedTo })
    .where(eq(transactions.id, tx.id))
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
