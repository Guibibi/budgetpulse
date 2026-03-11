import { and, desc, eq, sql } from 'drizzle-orm'
import {
  lmAccountExtras,
  lmAccountsCache,
  lmCategoriesCache,
  lmConnections,
  lmRecurringCache,
} from '../database/schema'
import { decrypt } from './crypto'
import { type LMCategory, LunchMoneyClient, decimalToCents, type LMRecurringItem } from './lunchmoney'
import type { useDB } from './db'

type DB = ReturnType<typeof useDB>

const ACCOUNTS_TTL_MINUTES = 15
const RECURRING_TTL_MINUTES = 60
const CATEGORIES_TTL_MINUTES = 60

export interface CacheRefreshResult {
  accountsRefreshed: number
  recurringRefreshed: number
  categoriesRefreshed: number
  errors: string[]
}

interface RefreshOptions {
  force?: boolean
}

export class LMConnectionMissingError extends Error {
  constructor() {
    super('Lunch Money is not connected for this user')
    this.name = 'LMConnectionMissingError'
  }
}

function nowIso() {
  return new Date().toISOString()
}

function dateToIsoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

function addDays(date: Date, days: number) {
  const next = new Date(date)
  next.setUTCDate(next.getUTCDate() + days)
  return next
}

function cadenceLabel(granularity: LMRecurringItem['transaction_criteria']['granularity'], quantity: number) {
  if (quantity === 1) {
    if (granularity === 'day') return 'daily'
    if (granularity === 'week') return 'weekly'
    if (granularity === 'month') return 'monthly'
    if (granularity === 'year') return 'yearly'
  }

  return `every ${quantity} ${granularity}${quantity === 1 ? '' : 's'}`
}

function parseIsoDate(dateString: string) {
  const date = new Date(`${dateString}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

function nextOccurrenceFromAnchor(
  anchorDate: string,
  granularity: LMRecurringItem['transaction_criteria']['granularity'],
  quantity: number,
  fromDate: Date,
): string | null {
  const anchor = parseIsoDate(anchorDate)
  if (!anchor) return null

  const step = Math.max(1, quantity)
  const cursor = new Date(anchor)

  for (let i = 0; i < 512; i++) {
    if (cursor >= fromDate) {
      return dateToIsoDate(cursor)
    }

    if (granularity === 'day') {
      cursor.setUTCDate(cursor.getUTCDate() + step)
      continue
    }

    if (granularity === 'week') {
      cursor.setUTCDate(cursor.getUTCDate() + step * 7)
      continue
    }

    if (granularity === 'month') {
      cursor.setUTCMonth(cursor.getUTCMonth() + step)
      continue
    }

    cursor.setUTCFullYear(cursor.getUTCFullYear() + step)
  }

  return null
}

function inferNextRecurringDate(item: LMRecurringItem, fromDate: Date): string | null {
  const expectedDates = item.matches?.expected_occurrence_dates ?? []
  const nextFromMatches = expectedDates
    .filter(date => date >= dateToIsoDate(fromDate))
    .sort()[0]

  if (nextFromMatches) {
    return nextFromMatches
  }

  return nextOccurrenceFromAnchor(
    item.transaction_criteria.anchor_date,
    item.transaction_criteria.granularity,
    item.transaction_criteria.quantity,
    fromDate,
  )
}

function flattenCategories(categories: LMCategory[]): LMCategory[] {
  const byId = new Map<number, LMCategory>()

  for (const category of categories) {
    byId.set(category.id, {
      ...category,
      children: undefined,
    })

    for (const child of category.children ?? []) {
      byId.set(child.id, {
        ...child,
        group_id: child.group_id ?? category.id,
        children: undefined,
      })
    }
  }

  return [...byId.values()]
}

async function latestTimestampForTable(
  db: DB,
  table: typeof lmAccountsCache | typeof lmRecurringCache | typeof lmCategoriesCache,
  userId: string,
) {
  const row = await db
    .select({ lastUpdated: table.lastUpdated })
    .from(table)
    .where(eq(table.userId, userId))
    .orderBy(desc(table.lastUpdated))
    .limit(1)

  return row[0]?.lastUpdated ?? null
}

export function isCacheFresh(lastUpdated: string | null, ttlMinutes: number): boolean {
  if (!lastUpdated) return false

  const last = new Date(lastUpdated)
  if (Number.isNaN(last.getTime())) return false

  const ageMs = Date.now() - last.getTime()
  return ageMs < ttlMinutes * 60 * 1000
}

export async function getConnectedLunchMoneyClient(db: DB, userId: string) {
  const connection = await db
    .select()
    .from(lmConnections)
    .where(eq(lmConnections.userId, userId))
    .get()

  if (!connection) {
    throw new LMConnectionMissingError()
  }

  const config = useRuntimeConfig()
  const apiKey = decrypt(connection.apiKeyEncrypted)
  const client = new LunchMoneyClient(apiKey, {
    baseUrl: config.lunchMoneyApiBase,
  })

  return { connection, client }
}

export async function refreshAccountsCache(
  db: DB,
  client: LunchMoneyClient,
  userId: string,
  options: RefreshOptions = {},
): Promise<number> {
  if (!options.force) {
    const latest = await latestTimestampForTable(db, lmAccountsCache, userId)
    if (isCacheFresh(latest, ACCOUNTS_TTL_MINUTES)) {
      const cachedCount = await db
        .select({ count: sql<number>`count(*)` })
        .from(lmAccountsCache)
        .where(eq(lmAccountsCache.userId, userId))
      return Number(cachedCount[0]?.count ?? 0)
    }
  }

  const fetched = await client.getAllAccounts()
  const now = nowIso()

  await db.delete(lmAccountsCache).where(eq(lmAccountsCache.userId, userId))

  if (fetched.length > 0) {
    await db.insert(lmAccountsCache).values(
      fetched.map(account => ({
        lmAccountId: account.id,
        userId,
        name: account.name,
        type: account.type,
        balance: decimalToCents(account.balance),
        currency: account.currency,
        institutionName: account.institutionName,
        creditLimit: account.limit == null ? null : decimalToCents(account.limit),
        isPlaid: account.isPlaid,
        lastUpdated: now,
      })),
    )
  }

  const existingExtras = await db
    .select({
      lmAccountId: lmAccountExtras.lmAccountId,
      interestRate: lmAccountExtras.interestRate,
      peakBalance: lmAccountExtras.peakBalance,
    })
    .from(lmAccountExtras)
    .where(eq(lmAccountExtras.userId, userId))

  const extrasByAccount = new Map(existingExtras.map(extra => [extra.lmAccountId, extra]))

  for (const account of fetched) {
    if (account.type !== 'credit') continue

    const debtBalance = Math.max(0, decimalToCents(account.balance))
    const existing = extrasByAccount.get(account.id)
    const currentPeak = existing?.peakBalance ?? 0

    if (debtBalance <= currentPeak) {
      continue
    }

    await db
      .insert(lmAccountExtras)
      .values({
        lmAccountId: account.id,
        userId,
        interestRate: existing?.interestRate ?? null,
        peakBalance: debtBalance,
        lastUpdated: now,
      })
      .onConflictDoUpdate({
        target: [lmAccountExtras.userId, lmAccountExtras.lmAccountId],
        set: {
          peakBalance: debtBalance,
          lastUpdated: now,
        },
      })
  }

  return fetched.length
}

export async function refreshRecurringCache(
  db: DB,
  client: LunchMoneyClient,
  userId: string,
  options: RefreshOptions = {},
): Promise<number> {
  if (!options.force) {
    const latest = await latestTimestampForTable(db, lmRecurringCache, userId)
    if (isCacheFresh(latest, RECURRING_TTL_MINUTES)) {
      const cachedCount = await db
        .select({ count: sql<number>`count(*)` })
        .from(lmRecurringCache)
        .where(eq(lmRecurringCache.userId, userId))
      return Number(cachedCount[0]?.count ?? 0)
    }
  }

  const today = new Date()
  const fromDate = dateToIsoDate(today)
  const toDate = dateToIsoDate(addDays(today, 120))

  const fetched = await client.getRecurringItems({
    startDate: fromDate,
    endDate: toDate,
    includeSuggested: false,
  })

  const now = nowIso()
  await db.delete(lmRecurringCache).where(eq(lmRecurringCache.userId, userId))

  if (fetched.length > 0) {
    await db.insert(lmRecurringCache).values(
      fetched
        .filter(item => item.status === 'reviewed')
        .map((item) => {
          const payee = item.overrides?.payee
            ?? item.transaction_criteria.payee
            ?? item.description
            ?? 'Recurring item'

          return {
            lmRecurringId: item.id,
            userId,
            payee,
            amount: Math.abs(decimalToCents(item.transaction_criteria.amount)),
            currency: item.transaction_criteria.currency,
            cadence: cadenceLabel(item.transaction_criteria.granularity, item.transaction_criteria.quantity),
            nextDate: inferNextRecurringDate(item, today),
            categoryId: item.overrides?.category_id ?? null,
            lastUpdated: now,
          }
        }),
    )
  }

  return fetched.length
}

export async function refreshCategoriesCache(
  db: DB,
  client: LunchMoneyClient,
  userId: string,
  options: RefreshOptions = {},
): Promise<number> {
  if (!options.force) {
    const latest = await latestTimestampForTable(db, lmCategoriesCache, userId)
    if (isCacheFresh(latest, CATEGORIES_TTL_MINUTES)) {
      const cachedCount = await db
        .select({ count: sql<number>`count(*)` })
        .from(lmCategoriesCache)
        .where(eq(lmCategoriesCache.userId, userId))
      return Number(cachedCount[0]?.count ?? 0)
    }
  }

  const fetched = flattenCategories(await client.getCategories())
  const now = nowIso()

  await db.delete(lmCategoriesCache).where(eq(lmCategoriesCache.userId, userId))

  if (fetched.length > 0) {
    await db.insert(lmCategoriesCache).values(
      fetched.map(category => ({
        lmCategoryId: category.id,
        userId,
        name: category.name,
        isIncome: category.is_income,
        isGroup: category.is_group,
        groupId: category.group_id,
        lastUpdated: now,
      })),
    )
  }

  return fetched.length
}

export async function refreshLMCache(
  db: DB,
  userId: string,
  options: RefreshOptions = {},
): Promise<CacheRefreshResult> {
  const { client } = await getConnectedLunchMoneyClient(db, userId)

  const result: CacheRefreshResult = {
    accountsRefreshed: 0,
    recurringRefreshed: 0,
    categoriesRefreshed: 0,
    errors: [],
  }

  await db
    .update(lmConnections)
    .set({
      syncStatus: 'syncing',
      errorMessage: null,
    })
    .where(eq(lmConnections.userId, userId))

  try {
    result.accountsRefreshed = await refreshAccountsCache(db, client, userId, options)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to refresh accounts cache'
    result.errors.push(`accounts: ${message}`)
  }

  try {
    result.recurringRefreshed = await refreshRecurringCache(db, client, userId, options)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to refresh recurring cache'
    result.errors.push(`recurring: ${message}`)
  }

  try {
    result.categoriesRefreshed = await refreshCategoriesCache(db, client, userId, options)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to refresh categories cache'
    result.errors.push(`categories: ${message}`)
  }

  const syncedAt = nowIso()
  await db
    .update(lmConnections)
    .set({
      lastSyncedAt: syncedAt,
      syncStatus: result.errors.length > 0 ? 'error' : 'idle',
      errorMessage: result.errors.length > 0 ? result.errors.join(' | ') : null,
    })
    .where(eq(lmConnections.userId, userId))

  return result
}

export async function ensureWarmLMCache(
  db: DB,
  userId: string,
) {
  const [accountsLatest, recurringLatest, categoriesLatest] = await Promise.all([
    latestTimestampForTable(db, lmAccountsCache, userId),
    latestTimestampForTable(db, lmRecurringCache, userId),
    latestTimestampForTable(db, lmCategoriesCache, userId),
  ])

  const shouldRefresh = !isCacheFresh(accountsLatest, ACCOUNTS_TTL_MINUTES)
    || !isCacheFresh(recurringLatest, RECURRING_TTL_MINUTES)
    || !isCacheFresh(categoriesLatest, CATEGORIES_TTL_MINUTES)

  if (!shouldRefresh) {
    return null
  }

  return refreshLMCache(db, userId)
}
