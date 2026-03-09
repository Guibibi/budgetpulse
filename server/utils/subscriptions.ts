import { and, eq, or } from 'drizzle-orm'
import type { Subscription } from '../database/schema'
import { categories, subscriptions, users } from '../database/schema'
import { useDB } from './db'

export type SubscriptionFrequency = 'monthly' | 'yearly' | 'weekly'
export type SubscriptionStatus = 'active' | 'cancelled' | 'flagged' | 'stale'

export interface SubscriptionResponse {
  id: string
  name: string
  amount: number
  frequency: SubscriptionFrequency
  annualCost: number
  categoryId: string | null
  categoryName: string | null
  accountId: string | null
  accountName: string | null
  nextBilling: string | null
  lastSeen: string | null
  status: SubscriptionStatus
  autoDetected: boolean
  notes: string | null
  createdAt: string
}

export interface SubscriptionTransactionCandidate {
  description: string
  amount: number
  date: string
  accountId: string
}

export interface ZombieAlert {
  subscriptionId: string
  subscriptionName: string
  transactionDescription: string
  date: string
}

interface AccessibleCategory {
  id: string
  name: string
}

type SubscriptionJoinedRow = Subscription & {
  accountName?: string | null
  categoryName?: string | null
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 24 * 60 * 60 * 1000

function centsToDollars(cents: number) {
  return Math.round(cents) / 100
}

export function subscriptionDollarsToCents(value: number) {
  return Math.round(value * 100)
}

export function normalizeIsoDate(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return null

  if (ISO_DATE_RE.test(trimmed)) {
    return trimmed
  }

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    return null
  }

  return parsed.toISOString().slice(0, 10)
}

function parseDate(value: string) {
  const normalized = value.includes('T') ? value : `${value}T00:00:00.000Z`
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function frequencyCycleDays(frequency: SubscriptionFrequency) {
  if (frequency === 'weekly') return 7
  if (frequency === 'yearly') return 365
  return 30
}

export function addBillingInterval(fromDate: string, frequency: SubscriptionFrequency) {
  const parsed = parseDate(fromDate)
  if (!parsed) return null

  const next = new Date(parsed)
  if (frequency === 'weekly') {
    next.setUTCDate(next.getUTCDate() + 7)
  } else if (frequency === 'yearly') {
    next.setUTCFullYear(next.getUTCFullYear() + 1)
  } else {
    next.setUTCMonth(next.getUTCMonth() + 1)
  }

  return next.toISOString().slice(0, 10)
}

export function calculateAnnualCost(amountCents: number, frequency: SubscriptionFrequency) {
  if (frequency === 'weekly') return amountCents * 52
  if (frequency === 'yearly') return amountCents
  return amountCents * 12
}

export function normalizeMerchantName(value: string) {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9.&/\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b(?:REF|PURCHASE|PAYMENT|DEBIT|CARD|POS|ONLINE|PENDING|CHECKCARD)\b/g, ' ')
    .replace(/\s+[A-Z0-9]{3,}$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function namesLikelyMatch(left: string, right: string) {
  const a = normalizeMerchantName(left)
  const b = normalizeMerchantName(right)
  if (!a || !b) return false
  return a === b || a.includes(b) || b.includes(a)
}

export function isStale(
  lastSeen: string | null,
  frequency: SubscriptionFrequency,
  now = new Date(),
) {
  if (!lastSeen) return false

  const parsed = parseDate(lastSeen)
  if (!parsed) return false

  const cycleDays = frequencyCycleDays(frequency)
  const elapsedMs = now.getTime() - parsed.getTime()
  return elapsedMs > cycleDays * 2 * DAY_MS
}

export function serializeSubscription(sub: SubscriptionJoinedRow): SubscriptionResponse {
  return {
    id: sub.id,
    name: sub.name,
    amount: centsToDollars(sub.amount),
    frequency: sub.frequency,
    annualCost: centsToDollars(sub.annualCost),
    categoryId: sub.categoryId,
    categoryName: sub.categoryName ?? null,
    accountId: sub.accountId,
    accountName: sub.accountName ?? null,
    nextBilling: sub.nextBilling,
    lastSeen: sub.lastSeen,
    status: sub.status,
    autoDetected: sub.autoDetected,
    notes: sub.notes,
    createdAt: sub.createdAt,
  }
}

export async function resolveAccessibleCategory(
  db: ReturnType<typeof useDB>,
  userId: string,
  categoryId: string,
): Promise<AccessibleCategory | null> {
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, userId))
    .get()

  const category = dbUser?.householdId
    ? await db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(
          and(
            eq(categories.id, categoryId),
            or(
              eq(categories.userId, userId),
              eq(categories.householdId, dbUser.householdId),
            ),
          ),
        )
        .get()
    : await db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
        .get()

  return category ?? null
}

export async function reconcileStaleSubscriptionStatuses(
  db: ReturnType<typeof useDB>,
  userId: string,
) {
  const rows = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId)))

  const toStale: string[] = []
  const toActive: string[] = []

  for (const sub of rows) {
    if (sub.status === 'cancelled' || sub.status === 'flagged') continue

    const stale = isStale(sub.lastSeen, sub.frequency)
    if (stale && sub.status !== 'stale') {
      toStale.push(sub.id)
    }

    if (!stale && sub.status === 'stale') {
      toActive.push(sub.id)
    }
  }

  for (const id of toStale) {
    await db
      .update(subscriptions)
      .set({ status: 'stale' })
      .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, userId)))
  }

  for (const id of toActive) {
    await db
      .update(subscriptions)
      .set({ status: 'active' })
      .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, userId)))
  }
}

export async function checkForZombieCharges(
  db: ReturnType<typeof useDB>,
  userId: string,
  newTransactions: SubscriptionTransactionCandidate[],
): Promise<ZombieAlert[]> {
  const expenseTransactions = newTransactions.filter(tx => tx.amount < 0)
  if (expenseTransactions.length === 0) return []

  const cancelled = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.status, 'cancelled')))

  const alerts: ZombieAlert[] = []

  for (const sub of cancelled) {
    const match = expenseTransactions.find((tx) => {
      const accountMatches = !sub.accountId || tx.accountId === sub.accountId
      return accountMatches && namesLikelyMatch(sub.name, tx.description)
    })

    if (!match) continue

    alerts.push({
      subscriptionId: sub.id,
      subscriptionName: sub.name,
      transactionDescription: match.description,
      date: match.date,
    })
  }

  return alerts
}

export async function updateSubscriptionLastSeen(
  db: ReturnType<typeof useDB>,
  userId: string,
  newTransactions: SubscriptionTransactionCandidate[],
) {
  const expenseTransactions = newTransactions.filter(tx => tx.amount < 0)
  if (expenseTransactions.length === 0) {
    return { zombieAlerts: [] as ZombieAlert[] }
  }

  const rows = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId)))

  const updates = new Map<string, {
    lastSeen: string
    status: SubscriptionStatus
    notes: string | null
    nextBilling: string | null
  }>()
  const zombieAlerts: ZombieAlert[] = []

  for (const sub of rows) {
    let latestMatch: SubscriptionTransactionCandidate | null = null

    for (const tx of expenseTransactions) {
      if (sub.accountId && tx.accountId !== sub.accountId) continue
      if (!namesLikelyMatch(sub.name, tx.description)) continue

      if (!latestMatch || tx.date > latestMatch.date) {
        latestMatch = tx
      }
    }

    if (!latestMatch) continue

    const normalizedDate = normalizeIsoDate(latestMatch.date)
    if (!normalizedDate) continue

    const nextBilling = addBillingInterval(normalizedDate, sub.frequency)
    const zombieDetected = sub.status === 'cancelled'
    const status = zombieDetected || sub.status === 'stale' ? 'active' : sub.status

    let notes = sub.notes
    if (zombieDetected) {
      const zombieNote = `Zombie charge detected on ${normalizedDate}`
      notes = notes
        ? (notes.includes(zombieNote) ? notes : `${notes}\n${zombieNote}`)
        : zombieNote
    }

    if (zombieDetected) {
      zombieAlerts.push({
        subscriptionId: sub.id,
        subscriptionName: sub.name,
        transactionDescription: latestMatch.description,
        date: normalizedDate,
      })
    }

    updates.set(sub.id, {
      lastSeen: normalizedDate,
      status,
      notes,
      nextBilling,
    })
  }

  for (const [id, update] of updates.entries()) {
    await db
      .update(subscriptions)
      .set(update)
      .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, userId)))
  }

  return { zombieAlerts }
}
