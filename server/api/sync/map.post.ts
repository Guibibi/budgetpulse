import { eq, and, ne } from 'drizzle-orm'
import { simplefinConnections, accounts } from '../../database/schema'
import type { Account } from '../../database/schema'
import { useDB } from '../../utils/db'
import { decrypt } from '../../utils/crypto'
import { SimpleFinClient } from '../../utils/simplefin'
import { consumeSimpleFinQuota, SimpleFinQuotaExceededError } from '../../utils/simplefin-quota'
import { syncUser } from '../../utils/sync-engine'
import type { SimpleFinAccount } from '../../utils/simplefin'

function inferAccountType(account: SimpleFinAccount): 'checking' | 'savings' | 'credit_card' {
  const balanceNum = parseFloat(account.balance)
  const nameLower = account.name.toLowerCase()
  const domainLower = (account.org.domain ?? '').toLowerCase()

  if (
    balanceNum < 0 ||
    nameLower.includes('credit') ||
    domainLower.includes('visa') ||
    domainLower.includes('mastercard') ||
    domainLower.includes('amex')
  ) {
    return 'credit_card'
  }

  return 'checking'
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const body = await readBody(event)
  const { simplefinAccountId, budgetpulseAccountId, createNew, newAccountName } = body ?? {}

  if (!simplefinAccountId || typeof simplefinAccountId !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'simplefinAccountId is required' })
  }

  if (!budgetpulseAccountId && !createNew) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Must provide either budgetpulseAccountId or createNew=true',
    })
  }

  const db = useDB()
  let mappedAccount: Account

  // Check no other account already has this simplefinId (except target if mapping existing)
  const conflictQuery = db
    .select()
    .from(accounts)
    .where(
      budgetpulseAccountId
        ? and(
            eq(accounts.userId, sessionUser.id),
            eq(accounts.simplefinId, simplefinAccountId),
            ne(accounts.id, budgetpulseAccountId),
          )
        : and(
            eq(accounts.userId, sessionUser.id),
            eq(accounts.simplefinId, simplefinAccountId),
          ),
    )

  const conflicts = await conflictQuery
  if (conflicts.length > 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Another account is already mapped to this SimpleFIN account',
    })
  }

  if (budgetpulseAccountId) {
    // Validate the target account belongs to this user
    const targetAccount = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, budgetpulseAccountId), eq(accounts.userId, sessionUser.id)))
      .get()

    if (!targetAccount) {
      throw createError({ statusCode: 404, statusMessage: 'Account not found' })
    }

    const [updated] = await db
      .update(accounts)
      .set({ simplefinId: simplefinAccountId })
      .where(eq(accounts.id, budgetpulseAccountId))
      .returning()

    mappedAccount = updated
  }
  else {
    // createNew path — need to fetch the SimpleFIN account
    const connection = await db
      .select()
      .from(simplefinConnections)
      .where(eq(simplefinConnections.userId, sessionUser.id))
      .get()

    if (!connection) {
      throw createError({ statusCode: 404, statusMessage: 'No SimpleFIN connection found' })
    }

    let accessUrl: string
    try {
      accessUrl = decrypt(connection.accessUrl)
    }
    catch {
      throw createError({ statusCode: 500, statusMessage: 'Failed to decrypt SimpleFIN access URL' })
    }

    const client = new SimpleFinClient(accessUrl)

    let simplefinData
    try {
      await consumeSimpleFinQuota(connection.id, { endpoint: 'accounts' })
      simplefinData = await client.fetchAccounts()
    }
    catch (err) {
      if (err instanceof SimpleFinQuotaExceededError) {
        throw createError({
          statusCode: 429,
          statusMessage: err.message,
          data: { retryAt: err.retryAt.toISOString() },
        })
      }
      throw createError({ statusCode: 502, statusMessage: String(err instanceof Error ? err.message : err) })
    }

    const sfAccount = simplefinData.accounts.find(a => a.id === simplefinAccountId)
    if (!sfAccount) {
      throw createError({ statusCode: 404, statusMessage: 'SimpleFIN account not found' })
    }

    const balanceCents = Math.round(parseFloat(sfAccount.balance) * 100)
    const accountType = inferAccountType(sfAccount)

    const [created] = await db
      .insert(accounts)
      .values({
        id: crypto.randomUUID(),
        userId: sessionUser.id,
        name: (typeof newAccountName === 'string' && newAccountName.trim()) ? newAccountName.trim() : sfAccount.name,
        type: accountType,
        balance: balanceCents,
        simplefinId: simplefinAccountId,
        visibility: 'private',
        createdAt: new Date().toISOString(),
      })
      .returning()

    mappedAccount = created
  }

  let syncError: string | null = null
  try {
    await syncUser(sessionUser.id)
  }
  catch (err) {
    syncError = err instanceof Error ? err.message : String(err)
  }

  return {
    ...mappedAccount,
    syncTriggered: true,
    syncError,
  }
})
