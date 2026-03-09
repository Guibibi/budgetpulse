import { and, eq, gte, lt } from 'drizzle-orm'
import { accounts, subscriptions, transactions } from '../../database/schema'
import { useDB } from '../../utils/db'
import { namesLikelyMatch, normalizeMerchantName, type SubscriptionFrequency } from '../../utils/subscriptions'

interface TransactionSample {
  description: string
  amount: number
  date: string
  accountId: string
  accountName: string
}

interface DetectionSuggestion {
  merchantName: string
  amount: number
  frequency: SubscriptionFrequency
  confidence: number
  lastSeen: string
  occurrences: number
  accountId: string
  accountName: string
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100
}

function daysBetween(left: string, right: string) {
  const leftDate = new Date(`${left}T00:00:00.000Z`)
  const rightDate = new Date(`${right}T00:00:00.000Z`)
  if (Number.isNaN(leftDate.getTime()) || Number.isNaN(rightDate.getTime())) {
    return null
  }
  return Math.abs(rightDate.getTime() - leftDate.getTime()) / (24 * 60 * 60 * 1000)
}

function evaluatePattern(samples: TransactionSample[]): DetectionSuggestion | null {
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

  let frequency: SubscriptionFrequency | null = null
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

  if (!frequency) return null

  confidence = clamp(confidence + (amountConsistency - 0.7) * 0.4, 0.45, 0.98)

  const lastSeen = sorted[sorted.length - 1]!.date
  const latestSample = sorted[sorted.length - 1]!

  return {
    merchantName,
    amount: roundCurrency(avgAmount / 100),
    frequency,
    confidence: roundCurrency(confidence),
    lastSeen,
    occurrences: sorted.length,
    accountId: latestSample.accountId,
    accountName: latestSample.accountName,
  }
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const lookbackStart = new Date()
  lookbackStart.setUTCDate(lookbackStart.getUTCDate() - 430)
  const startDate = lookbackStart.toISOString().slice(0, 10)
  const tomorrow = new Date()
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const endDate = tomorrow.toISOString().slice(0, 10)

  const rows = await db
    .select({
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
        eq(accounts.userId, sessionUser.id),
        gte(transactions.date, startDate),
        lt(transactions.date, endDate),
        lt(transactions.amount, 0),
      ),
    )

  if (rows.length === 0) {
    return { suggestions: [] }
  }

  const trackedSubscriptions = await db
    .select({
      name: subscriptions.name,
    })
    .from(subscriptions)
    .where(eq(subscriptions.userId, sessionUser.id))

  const trackedNames = trackedSubscriptions.map(row => row.name)

  const groups = new Map<string, TransactionSample[]>()

  for (const row of rows) {
    const normalized = normalizeMerchantName(row.description)
    if (!normalized) continue

    const key = `${normalized}::${row.accountId}`
    const bucket = groups.get(key) ?? []
    bucket.push({
      description: row.description,
      amount: row.amount,
      date: row.date,
      accountId: row.accountId,
      accountName: row.accountName,
    })
    groups.set(key, bucket)
  }

  const suggestions: DetectionSuggestion[] = []
  for (const sampleGroup of groups.values()) {
    const suggestion = evaluatePattern(sampleGroup)
    if (!suggestion) continue

    const alreadyTracked = trackedNames.some(name => namesLikelyMatch(name, suggestion.merchantName))
    if (alreadyTracked) continue

    const duplicateSuggestion = suggestions.some(existing =>
      existing.accountId === suggestion.accountId
      && namesLikelyMatch(existing.merchantName, suggestion.merchantName),
    )

    if (duplicateSuggestion) continue

    suggestions.push(suggestion)
  }

  suggestions.sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence
    if (b.occurrences !== a.occurrences) return b.occurrences - a.occurrences
    if (b.amount !== a.amount) return b.amount - a.amount
    return a.merchantName.localeCompare(b.merchantName)
  })

  return { suggestions }
})
