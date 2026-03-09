import type { SavingsBucket, SavingsTransaction } from '../database/schema'

export type SavingsBucketStatus = 'active' | 'paused' | 'completed'

export interface SavingsBucketResponse {
  id: string
  userId: string
  householdId: string | null
  isHousehold: boolean
  name: string
  icon: string | null
  color: string | null
  targetAmount: number
  currentAmount: number
  monthlyContribution: number
  targetDate: string | null
  priority: number
  status: SavingsBucketStatus
  createdAt: string
  completedAt: string | null
  progress: number
  eta: string | null
}

export interface SavingsTransactionResponse {
  id: string
  amount: number
  note: string | null
  date: string
  createdAt: string
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAYS_PER_MONTH = 30.4375

function centsToDollars(cents: number) {
  return Math.round(cents) / 100
}

export function savingsCentsToDollars(cents: number) {
  return centsToDollars(cents)
}

export function dollarsToCents(amount: number) {
  return Math.round(amount * 100)
}

export function normalizeDate(value: string) {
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

export function calculateBucketProgress(currentAmountCents: number, targetAmountCents: number) {
  if (targetAmountCents <= 0) return 0
  const raw = (currentAmountCents / targetAmountCents) * 100
  const clamped = Math.max(0, Math.min(100, raw))
  return Math.round(clamped * 100) / 100
}

export function calculateBucketEta(
  currentAmountCents: number,
  targetAmountCents: number,
  monthlyContributionCents: number,
  fromDate = new Date(),
) {
  if (monthlyContributionCents <= 0 || currentAmountCents >= targetAmountCents) {
    return null
  }

  const remainingCents = targetAmountCents - currentAmountCents
  const monthsRemaining = remainingCents / monthlyContributionCents

  if (!Number.isFinite(monthsRemaining) || monthsRemaining <= 0) {
    return null
  }

  const daysRemaining = Math.ceil(monthsRemaining * DAYS_PER_MONTH)
  const eta = new Date(fromDate)
  eta.setUTCDate(eta.getUTCDate() + daysRemaining)

  return eta.toISOString()
}

export function serializeSavingsBucket(bucket: SavingsBucket): SavingsBucketResponse {
  return {
    id: bucket.id,
    userId: bucket.userId,
    householdId: bucket.householdId,
    isHousehold: bucket.householdId != null,
    name: bucket.name,
    icon: bucket.icon,
    color: bucket.color,
    targetAmount: centsToDollars(bucket.targetAmount),
    currentAmount: centsToDollars(bucket.currentAmount),
    monthlyContribution: centsToDollars(bucket.monthlyContribution),
    targetDate: bucket.targetDate,
    priority: bucket.priority,
    status: bucket.status,
    createdAt: bucket.createdAt,
    completedAt: bucket.completedAt,
    progress: calculateBucketProgress(bucket.currentAmount, bucket.targetAmount),
    eta: calculateBucketEta(bucket.currentAmount, bucket.targetAmount, bucket.monthlyContribution),
  }
}

export function serializeSavingsTransaction(tx: SavingsTransaction): SavingsTransactionResponse {
  return {
    id: tx.id,
    amount: centsToDollars(tx.amount),
    note: tx.note,
    date: tx.date,
    createdAt: tx.createdAt,
  }
}
