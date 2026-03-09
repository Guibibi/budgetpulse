import { randomUUID } from 'node:crypto'
import { eq, and, isNotNull } from 'drizzle-orm'
import { useDB } from './db'
import {
  simplefinConnections,
  accounts,
  transactions,
} from '../database/schema'
import { decrypt } from './crypto'
import { SimpleFinClient } from './simplefin'
import { consumeSimpleFinQuota, SimpleFinQuotaExceededError } from './simplefin-quota'
import { loadRules, categorize } from './categorizer'

export interface SyncResult {
  synced: number
  updated: number
  skipped: number
  categorized: number
}

export async function syncUser(userId: string): Promise<SyncResult> {
  const db = useDB()
  const result: SyncResult = {
    synced: 0,
    updated: 0,
    skipped: 0,
    categorized: 0,
  }

  // 1. Load the user's SimpleFIN connection
  const [connection] = await db
    .select()
    .from(simplefinConnections)
    .where(eq(simplefinConnections.userId, userId))
    .limit(1)

  if (!connection) {
    throw new Error(`No SimpleFIN connection found for user ${userId}`)
  }

  try {
    // 2. Decrypt the access URL
    const accessUrl = decrypt(connection.accessUrl)

    // 3. Determine start date
    let startDate: Date
    if (connection.lastSyncedAt) {
      startDate = new Date(connection.lastSyncedAt)
      startDate.setDate(startDate.getDate() - 3) // 3-day overlap buffer
    }
    else {
      startDate = new Date()
      startDate.setDate(startDate.getDate() - 90) // 90 days ago
    }

    // 4. Fetch from SimpleFIN
    const client = new SimpleFinClient(accessUrl)
    await consumeSimpleFinQuota(connection.id, { endpoint: 'accounts' })
    const sfResponse = await client.fetchAccounts(startDate)

    // 5. Get mapped BudgetPulse accounts (those with simplefinId set), index by simplefinId
    const mappedAccounts = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.userId, userId), isNotNull(accounts.simplefinId)))

    const accountBySimplefinId = new Map(
      mappedAccounts.map(a => [a.simplefinId!, a]),
    )

    // 6. Load categorization rules once for batch use
    const rules = await loadRules(userId)

    // 7. Process each SimpleFIN account
    for (const sfAccount of sfResponse.accounts) {
      const budgetAccount = accountBySimplefinId.get(sfAccount.id)
      if (!budgetAccount) continue

      // 7a. Update account balance
      const balanceCents = Math.round(parseFloat(sfAccount.balance) * 100)
      await db
        .update(accounts)
        .set({ balance: balanceCents })
        .where(eq(accounts.id, budgetAccount.id))

      // 7b. Process transactions
      for (const sfTxn of sfAccount.transactions) {
        // Check if this simplefinId already exists
        const [existing] = await db
          .select()
          .from(transactions)
          .where(eq(transactions.simplefinId, sfTxn.id))
          .limit(1)

        if (existing) {
          // If it was pending and now it's posted, update it
          if (existing.isPending && !sfTxn.pending) {
            await db
              .update(transactions)
              .set({ isPending: false })
              .where(eq(transactions.id, existing.id))
            result.updated++
          }
          else {
            result.skipped++
          }
          continue
        }

        // Insert new transaction
        const description = sfTxn.payee || sfTxn.description
        const amountCents = Math.round(parseFloat(sfTxn.amount) * 100)
        const date = new Date(sfTxn.posted * 1000).toISOString().split('T')[0]

        const categoryId = await categorize(description, userId, rules)

        await db.insert(transactions).values({
          id: randomUUID(),
          accountId: budgetAccount.id,
          categoryId: categoryId ?? undefined,
          amount: amountCents,
          description,
          date,
          simplefinId: sfTxn.id,
          isPending: sfTxn.pending,
          isRecurring: false,
          createdAt: new Date().toISOString(),
        })

        result.synced++
        if (categoryId) {
          result.categorized++
        }
      }
    }

    // 8. Update connection: mark as idle with lastSyncedAt
    await db
      .update(simplefinConnections)
      .set({
        lastSyncedAt: new Date().toISOString(),
        syncStatus: 'idle',
        errorMessage: null,
      })
      .where(eq(simplefinConnections.id, connection.id))
  }
  catch (err) {
    // 9. On error, record it in DB then re-throw
    const message = err instanceof Error ? err.message : String(err)
    const isQuotaError = err instanceof SimpleFinQuotaExceededError
    await db
      .update(simplefinConnections)
      .set({
        syncStatus: isQuotaError ? 'idle' : 'error',
        errorMessage: message,
      })
      .where(eq(simplefinConnections.id, connection.id))
    throw err
  }

  return result
}
