import { randomUUID } from 'node:crypto'
import { eq, and, inArray, isNotNull, desc } from 'drizzle-orm'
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
import { updateSubscriptionLastSeen, type SubscriptionTransactionCandidate } from './subscriptions'

export interface SyncResult {
  synced: number
  updated: number
  skipped: number
  categorized: number
  errors: string[]
}

const STALE_DATA_DAYS = 14

export async function syncUser(userId: string): Promise<SyncResult> {
  const db = useDB()
  const result: SyncResult = {
    synced: 0,
    updated: 0,
    skipped: 0,
    categorized: 0,
    errors: [],
  }
  const insertedTransactions: SubscriptionTransactionCandidate[] = []

  // 1. Load the user's SimpleFIN connection
  const connection = await db
    .select()
    .from(simplefinConnections)
    .where(eq(simplefinConnections.userId, userId))
    .limit(1)
    .get()

  if (!connection) {
    throw new Error(`No SimpleFIN connection found for user ${userId}`)
  }

  try {
    // 2. Decrypt the access URL
    const accessUrl = decrypt(connection.accessUrl)

    // 3. Load mapped BudgetPulse accounts (those with simplefinId set), index by simplefinId
    const mappedAccounts = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.userId, userId), isNotNull(accounts.simplefinId)))

    const accountBySimplefinId = new Map(
      mappedAccounts.map(a => [a.simplefinId!, a]),
    )

    if (mappedAccounts.length === 0) {
      await db
        .update(simplefinConnections)
        .set({
          syncStatus: 'idle',
          errorMessage: null,
        })
        .where(eq(simplefinConnections.id, connection.id))
      return result
    }

    // 4. Determine start date
    // If no SimpleFIN transactions exist yet for mapped accounts, force a 90-day backfill.
    const mappedAccountIds = mappedAccounts.map(account => account.id)
    const existingSyncedTxn = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          inArray(transactions.accountId, mappedAccountIds),
          isNotNull(transactions.simplefinId),
        ),
      )
      .limit(1)
      .get()

    const latestSyncedTxn = await db
      .select({ date: transactions.date })
      .from(transactions)
      .where(
        and(
          inArray(transactions.accountId, mappedAccountIds),
          isNotNull(transactions.simplefinId),
        ),
      )
      .orderBy(desc(transactions.date))
      .get()

    let startDate: Date
    if (!existingSyncedTxn) {
      startDate = new Date()
      startDate.setDate(startDate.getDate() - 90) // initial backfill window
    }
    else if (latestSyncedTxn?.date) {
      const latestDate = new Date(`${latestSyncedTxn.date}T00:00:00.000Z`)
      const ageDays = (Date.now() - latestDate.getTime()) / (24 * 60 * 60 * 1000)

      if (ageDays > STALE_DATA_DAYS) {
        // Upstream may have delayed historical availability; retry with a wider window.
        startDate = new Date()
        startDate.setDate(startDate.getDate() - 90)
      }
      else if (connection.lastSyncedAt) {
        startDate = new Date(connection.lastSyncedAt)
        startDate.setDate(startDate.getDate() - 3) // overlap buffer for dedup safety
      }
      else {
        startDate = new Date()
        startDate.setDate(startDate.getDate() - 90)
      }
    }
    else if (connection.lastSyncedAt) {
      startDate = new Date(connection.lastSyncedAt)
      startDate.setDate(startDate.getDate() - 3) // 3-day overlap buffer
    }
    else {
      startDate = new Date()
      startDate.setDate(startDate.getDate() - 90) // 90 days ago
    }

    // 5. Fetch from SimpleFIN
    const client = new SimpleFinClient(accessUrl)
    await consumeSimpleFinQuota(connection.id, { endpoint: 'accounts' })
    const sfResponse = await client.fetchAccounts(startDate)
    console.log('[simplefin] raw response:', JSON.stringify(sfResponse, null, 2))

    if (Array.isArray(sfResponse.errors)) {
      result.errors.push(...sfResponse.errors)
    }

    // 6. Load categorization rules once for batch use
    const rules = await loadRules(userId)

    // 7. Process each SimpleFIN account
    for (const sfAccount of sfResponse.accounts) {
      const budgetAccount = accountBySimplefinId.get(sfAccount.id)
      if (!budgetAccount) continue

      // 7a. Update account balance
      const balanceCents = Math.round(parseFloat(sfAccount.balance) * 100)
      const debtBalanceCents = balanceCents < 0 ? Math.abs(balanceCents) : 0
      const nextPeakBalance = budgetAccount.type === 'credit_card'
        ? Math.max(budgetAccount.peakBalance ?? 0, debtBalanceCents)
        : budgetAccount.peakBalance ?? null

      await db
        .update(accounts)
        .set({
          balance: balanceCents,
          peakBalance: nextPeakBalance,
        })
        .where(eq(accounts.id, budgetAccount.id))

      // 7b. Process transactions
      for (const sfTxn of sfAccount.transactions) {
        // Check if this simplefinId already exists
        const existing = await db
          .select()
          .from(transactions)
          .where(eq(transactions.simplefinId, sfTxn.id))
          .limit(1)
          .get()

        if (existing) {
          // If it was pending and now it's posted, update it
          if (existing.isPending && !sfTxn.pending) {
            await db
              .update(transactions)
              .set({ isPending: false })
              .where(eq(transactions.id, existing.id))
            result.updated++
            insertedTransactions.push({
              accountId: existing.accountId,
              description: existing.description,
              amount: existing.amount,
              date: existing.date,
            })
          }
          else {
            result.skipped++
          }
          continue
        }

        // Insert new transaction
        const description = sfTxn.payee || sfTxn.description
        const amountCents = Math.round(parseFloat(sfTxn.amount) * 100)
        const date = new Date(sfTxn.posted * 1000).toISOString().slice(0, 10)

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
        if (!sfTxn.pending) {
          insertedTransactions.push({
            accountId: budgetAccount.id,
            description,
            amount: amountCents,
            date,
          })
        }
        if (categoryId) {
          result.categorized++
        }
      }
    }

    if (insertedTransactions.length > 0) {
      await updateSubscriptionLastSeen(db, userId, insertedTransactions)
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
