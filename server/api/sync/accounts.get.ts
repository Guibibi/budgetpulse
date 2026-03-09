import { eq } from 'drizzle-orm'
import { simplefinConnections, accounts } from '../../database/schema'
import { useDB } from '../../utils/db'
import { decrypt } from '../../utils/crypto'
import { SimpleFinClient } from '../../utils/simplefin'
import { consumeSimpleFinQuota, SimpleFinQuotaExceededError } from '../../utils/simplefin-quota'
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

  const db = useDB()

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

  const userAccounts = await db
    .select()
    .from(accounts)
    .where(eq(accounts.userId, sessionUser.id))

  const mappingBySimplefinId = new Map<string, string>()
  for (const acc of userAccounts) {
    if (acc.simplefinId) {
      mappingBySimplefinId.set(acc.simplefinId, acc.id)
    }
  }

  return simplefinData.accounts.map((sfAccount) => {
    const mappedAccountId = mappingBySimplefinId.get(sfAccount.id)
    return {
      id: sfAccount.id,
      name: sfAccount.name,
      org: {
        domain: sfAccount.org.domain,
        name: sfAccount.org.name,
      },
      type: inferAccountType(sfAccount),
      balance: parseFloat(sfAccount.balance),
      currency: sfAccount.currency,
      mapped: mappedAccountId !== undefined,
      mappedAccountId: mappedAccountId ?? undefined,
    }
  })
})
