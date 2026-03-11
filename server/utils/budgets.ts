import { and, eq, ne, or } from 'drizzle-orm'
import { accounts, categories, users } from '../database/schema'
import type { useDB } from './db'

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

function formatMonth(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

export function getCurrentMonth(): string {
  return formatMonth(new Date())
}

export function parseMonthParam(month: unknown): string {
  if (month == null || month === '') {
    return getCurrentMonth()
  }

  if (typeof month !== 'string' || !MONTH_RE.test(month)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'month must be in YYYY-MM format',
    })
  }

  return month
}

export function getMonthRange(month: string): { startDate: string, endDate: string } {
  const [year, monthNum] = month.split('-').map(Number) as [number, number]
  const start = new Date(Date.UTC(year, monthNum - 1, 1))
  const end = new Date(Date.UTC(year, monthNum, 1))
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  }
}

export function shiftMonth(month: string, offset: number): string {
  const [year, monthNum] = month.split('-').map(Number) as [number, number]
  const date = new Date(Date.UTC(year, monthNum - 1, 1))
  date.setUTCMonth(date.getUTCMonth() + offset)
  return formatMonth(date)
}

export function listRecentMonths(monthCount: number, currentMonth = getCurrentMonth()): string[] {
  const result: string[] = []
  for (let i = monthCount - 1; i >= 0; i -= 1) {
    result.push(shiftMonth(currentMonth, -i))
  }
  return result
}

export function parseMonthsCount(value: unknown, defaultValue: number, maxValue: number): number {
  if (value == null || value === '') {
    return defaultValue
  }

  const parsed = Number.parseInt(String(value), 10)
  if (!Number.isFinite(parsed) || parsed < 1) {
    throw createError({
      statusCode: 400,
      statusMessage: 'months must be a positive integer',
    })
  }

  return Math.min(parsed, maxValue)
}

export function centsToDollars(cents: number): number {
  return cents / 100
}

export function roundToNearestFiveDollars(cents: number): number {
  return Math.max(0, Math.round(cents / 500) * 500)
}

export async function getBudgetScope(db: ReturnType<typeof useDB>, userId: string) {
  const dbUser = await db
    .select({
      id: users.id,
      householdId: users.householdId,
    })
    .from(users)
    .where(eq(users.id, userId))
    .get()

  if (!dbUser) {
    throw createError({ statusCode: 401, statusMessage: 'User not found' })
  }

  const accountRows = dbUser.householdId
    ? await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(
          or(
            eq(accounts.userId, userId),
            and(
              eq(accounts.householdId, dbUser.householdId),
              ne(accounts.visibility, 'private'),
            ),
          ),
        )
    : await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.userId, userId))

  const accountIds = accountRows.map(row => row.id)

  const categoryWhere = dbUser.householdId
    ? or(
        eq(categories.userId, userId),
        eq(categories.householdId, dbUser.householdId),
      )
    : eq(categories.userId, userId)

  return {
    householdId: dbUser.householdId,
    accountIds,
    categoryWhere,
  }
}
