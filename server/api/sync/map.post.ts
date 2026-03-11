import { eq, and, ne } from 'drizzle-orm'
import { simplefinConnections, accounts } from '../../database/schema'
import { useDB } from '../../utils/db'
import { decrypt } from '../../utils/crypto'
import { SimpleFinClient } from '../../utils/simplefin'
import { consumeSimpleFinQuota, SimpleFinQuotaExceededError } from '../../utils/simplefin-quota'
import { syncUser } from '../../utils/sync-engine'

type AccountType = 'checking' | 'savings' | 'credit_card'

interface CreateNewSimplefinAccountInput {
  id: string
  name: string
  org: { domain: string; name?: string }
  type?: AccountType
  balance: number
}

function inferAccountType(account: { balance: number; name: string; org: { domain?: string } }): AccountType {
  const balanceNum = account.balance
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

function isAccountType(value: unknown): value is AccountType {
  return value === 'checking' || value === 'savings' || value === 'credit_card'
}

function toClientAccount(account: typeof accounts.$inferSelect) {
  return {
    ...account,
    balance: account.balance / 100,
    peakBalance: account.peakBalance != null ? account.peakBalance / 100 : null,
    creditLimit: account.creditLimit != null ? account.creditLimit / 100 : null,
    interestRate: account.interestRate != null ? account.interestRate * 100 : null,
  }
}

function parseCreateNewSimplefinAccountInput(raw: unknown, expectedSimplefinAccountId: string): CreateNewSimplefinAccountInput | null {
  if (!raw || typeof raw !== 'object') return null

  const value = raw as {
    id?: unknown
    name?: unknown
    org?: { domain?: unknown; name?: unknown } | unknown
    type?: unknown
    balance?: unknown
  }

  if (typeof value.id !== 'string' || value.id !== expectedSimplefinAccountId) return null
  if (typeof value.name !== 'string' || value.name.trim() === '') return null
  if (!value.org || typeof value.org !== 'object') return null

  const org = value.org as { domain?: unknown; name?: unknown }
  if (typeof org.domain !== 'string') return null

  const parsedBalance = typeof value.balance === 'number'
    ? value.balance
    : (typeof value.balance === 'string' ? parseFloat(value.balance) : Number.NaN)
  if (!Number.isFinite(parsedBalance)) return null

  return {
    id: value.id,
    name: value.name,
    org: {
      domain: org.domain,
      name: typeof org.name === 'string' && org.name.trim().length > 0 ? org.name : undefined,
    },
    type: isAccountType(value.type) ? value.type : undefined,
    balance: parsedBalance,
  }
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const body = await readBody(event)
  const { simplefinAccountId, budgetpulseAccountId, createNew, newAccountName, skipSync, simplefinAccount } = body ?? {}
  const shouldSkipSync = skipSync === true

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
  let mappedAccount: typeof accounts.$inferSelect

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

    const updated = await db
      .update(accounts)
      .set({ simplefinId: simplefinAccountId })
      .where(eq(accounts.id, budgetpulseAccountId))
      .returning()
      .get()
    if (!updated) {
      throw createError({ statusCode: 404, statusMessage: 'Account not found' })
    }

    mappedAccount = updated
  }
  else {
    const createInputFromClient = parseCreateNewSimplefinAccountInput(simplefinAccount, simplefinAccountId)
    let newAccountSeed: CreateNewSimplefinAccountInput | null = createInputFromClient

    // Fallback for older clients that don't send account metadata.
    if (!newAccountSeed) {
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

      newAccountSeed = {
        id: sfAccount.id,
        name: sfAccount.name,
        org: {
          domain: sfAccount.org.domain,
          name: sfAccount.org.name,
        },
        balance: parseFloat(sfAccount.balance),
      }
    }

    if (!newAccountSeed) {
      throw createError({ statusCode: 500, statusMessage: 'Failed to prepare account data for mapping' })
    }

    const safeBalance = Number.isFinite(newAccountSeed.balance) ? newAccountSeed.balance : 0
    const balanceCents = Math.round(safeBalance * 100)
    const accountType = newAccountSeed.type ?? inferAccountType(newAccountSeed)
    const peakBalanceCents = accountType === 'credit_card' && balanceCents < 0
      ? Math.abs(balanceCents)
      : 0

    const created = await db
      .insert(accounts)
      .values({
        id: crypto.randomUUID(),
        userId: sessionUser.id,
        name: (typeof newAccountName === 'string' && newAccountName.trim()) ? newAccountName.trim() : newAccountSeed.name,
        type: accountType,
        balance: balanceCents,
        peakBalance: accountType === 'credit_card' ? peakBalanceCents : undefined,
        simplefinId: simplefinAccountId,
        visibility: 'private',
        createdAt: new Date().toISOString(),
      })
      .returning()
      .get()
    if (!created) {
      throw createError({ statusCode: 500, statusMessage: 'Failed to create account during mapping' })
    }

    mappedAccount = created
  }

  let syncTriggered = false
  let syncError: string | null = null
  if (!shouldSkipSync) {
    syncTriggered = true
    try {
      await syncUser(sessionUser.id)
    }
    catch (err) {
      syncError = err instanceof Error ? err.message : String(err)
    }
  }

  return {
    ...toClientAccount(mappedAccount),
    syncTriggered,
    syncError,
  }
})
