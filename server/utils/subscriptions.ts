import { and, eq, gte, inArray, lt } from 'drizzle-orm'
import type { Subscription } from '../database/schema'
import { accounts, subscriptions, transactions } from '../database/schema'
import type { useDB } from './db'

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

interface TransactionPatternSample {
  id: string
  description: string
  amount: number
  date: string
  accountId: string
  accountName: string
}

export interface DetectedPattern {
  merchantName: string
  estimatedAmount: number
  estimatedFrequency: SubscriptionFrequency | 'irregular'
  confidence: number
  occurrences: number
  lastSeen: string
  sampleTransactionIds: string[]
  accountId: string
  accountName: string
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

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function round(value: number) {
  return Math.round(value * 100) / 100
}

function daysBetween(left: string, right: string) {
  const leftDate = parseDate(left)
  const rightDate = parseDate(right)
  if (!leftDate || !rightDate) {
    return null
  }

  return Math.abs(rightDate.getTime() - leftDate.getTime()) / DAY_MS
}

function median(values: number[]) {
  if (values.length === 0) return 0

  const sorted = values.slice().sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)

  if (sorted.length % 2 === 1) {
    return sorted[middle]!
  }

  return (sorted[middle - 1]! + sorted[middle]!) / 2
}

function evaluatePattern(samples: TransactionPatternSample[]): DetectedPattern | null {
  if (samples.length < 2) return null

  const sorted = samples.slice().sort((a, b) => a.date.localeCompare(b.date))
  const merchantName = normalizeMerchantName(sorted[0]!.description)
  if (!merchantName) return null

  const amounts = sorted.map(sample => Math.abs(sample.amount))
  const avgAmount = amounts.reduce((sum, amount) => sum + amount, 0) / amounts.length
  if (!Number.isFinite(avgAmount) || avgAmount <= 0) return null

  const amountConsistency = amounts.filter((amount) => {
    const delta = Math.abs(amount - avgAmount)
    return delta <= avgAmount * 0.1
  }).length / amounts.length

  if (amountConsistency < 0.6) {
    return null
  }

  const intervals: number[] = []
  for (let index = 1; index < sorted.length; index += 1) {
    const interval = daysBetween(sorted[index - 1]!.date, sorted[index]!.date)
    if (interval != null) {
      intervals.push(interval)
    }
  }

  if (intervals.length === 0) return null

  const weeklyRegularity = intervals.filter(interval => interval >= 5 && interval <= 9).length / intervals.length
  const monthlyRegularity = intervals.filter(interval => interval >= 25 && interval <= 35).length / intervals.length
  const yearlyRegularity = intervals.filter(interval => interval >= 330 && interval <= 395).length / intervals.length

  let frequency: SubscriptionFrequency | 'irregular' | null = null
  let confidence = 0

  if (sorted.length >= 4 && weeklyRegularity >= 0.6) {
    frequency = 'weekly'
    confidence = 0.72 + Math.min(0.12, (sorted.length - 4) * 0.03)
  }

  if (sorted.length >= 2 && monthlyRegularity >= 0.6) {
    const monthlyConfidence = (sorted.length >= 3 ? 0.8 : 0.62) + Math.min(0.1, (sorted.length - 3) * 0.02)
    if (!frequency || monthlyConfidence > confidence) {
      frequency = 'monthly'
      confidence = monthlyConfidence
    }
  }

  if (sorted.length >= 2 && yearlyRegularity >= 0.5) {
    const yearlyConfidence = 0.66 + Math.min(0.1, (sorted.length - 2) * 0.03)
    if (!frequency || yearlyConfidence > confidence) {
      frequency = 'yearly'
      confidence = yearlyConfidence
    }
  }

  if (!frequency && sorted.length >= 3) {
    frequency = 'irregular'
    confidence = 0.48 + Math.min(0.18, (sorted.length - 3) * 0.04)
  }

  if (!frequency) return null

  if (frequency === 'irregular') {
    confidence = clamp(confidence + (amountConsistency - 0.7) * 0.25, 0.35, 0.82)
  } else {
    confidence = clamp(confidence + (amountConsistency - 0.7) * 0.4, 0.45, 0.98)
  }

  const lastSeenSample = sorted[sorted.length - 1]!
  const estimatedAmount = Math.round(median(amounts))
  const sampleTransactionIds = sorted
    .slice(-5)
    .map(sample => sample.id)
    .reverse()

  return {
    merchantName,
    estimatedAmount,
    estimatedFrequency: frequency,
    confidence: round(confidence),
    occurrences: sorted.length,
    lastSeen: lastSeenSample.date,
    sampleTransactionIds,
    accountId: lastSeenSample.accountId,
    accountName: lastSeenSample.accountName,
  }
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

export async function detectRecurringPatterns(
  db: ReturnType<typeof useDB>,
  _userId: string,
  accountIds: string[],
): Promise<DetectedPattern[]> {
  if (accountIds.length === 0) return []

  const lookbackStart = new Date()
  lookbackStart.setUTCDate(lookbackStart.getUTCDate() - 430)
  const startDate = lookbackStart.toISOString().slice(0, 10)

  const tomorrow = new Date()
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const endDate = tomorrow.toISOString().slice(0, 10)

  const rows = await db
    .select({
      id: transactions.id,
      description: transactions.description,
      amount: transactions.amount,
      date: transactions.date,
      accountId: transactions.accountId,
      accountName: accounts.name,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        inArray(transactions.accountId, accountIds),
        gte(transactions.date, startDate),
        lt(transactions.date, endDate),
        lt(transactions.amount, 0),
      ),
    )

  if (rows.length === 0) {
    return []
  }

  const groups = new Map<string, TransactionPatternSample[]>()
  for (const row of rows) {
    const normalized = normalizeMerchantName(row.description)
    if (!normalized) continue

    const key = `${normalized}::${row.accountId}`
    const bucket = groups.get(key) ?? []
    bucket.push({
      id: row.id,
      description: row.description,
      amount: row.amount,
      date: row.date,
      accountId: row.accountId,
      accountName: row.accountName,
    })
    groups.set(key, bucket)
  }

  const patterns: DetectedPattern[] = []
  for (const samples of groups.values()) {
    const detected = evaluatePattern(samples)
    if (!detected) continue

    const duplicate = patterns.some(existing =>
      existing.accountId === detected.accountId
      && namesLikelyMatch(existing.merchantName, detected.merchantName),
    )

    if (duplicate) continue
    patterns.push(detected)
  }

  return patterns.sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence
    if (b.occurrences !== a.occurrences) return b.occurrences - a.occurrences
    if (b.estimatedAmount !== a.estimatedAmount) return b.estimatedAmount - a.estimatedAmount
    return a.merchantName.localeCompare(b.merchantName)
  })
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
