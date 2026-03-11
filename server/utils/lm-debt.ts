import { and, eq } from 'drizzle-orm'
import { lmAccountExtras, lmAccountsCache } from '../database/schema'
import type { useDB } from './db'

type DB = ReturnType<typeof useDB>

export interface LMDebtCard {
  id: string
  lmAccountId: number
  name: string
  balanceCents: number
  creditLimitCents: number | null
  aprDecimal: number
  peakBalanceCents: number
}

export async function getLMDebtCards(db: DB, userId: string): Promise<LMDebtCard[]> {
  const rows = await db
    .select({
      lmAccountId: lmAccountsCache.lmAccountId,
      name: lmAccountsCache.name,
      balance: lmAccountsCache.balance,
      creditLimit: lmAccountsCache.creditLimit,
      interestRate: lmAccountExtras.interestRate,
      peakBalance: lmAccountExtras.peakBalance,
    })
    .from(lmAccountsCache)
    .leftJoin(
      lmAccountExtras,
      and(
        eq(lmAccountExtras.userId, lmAccountsCache.userId),
        eq(lmAccountExtras.lmAccountId, lmAccountsCache.lmAccountId),
      ),
    )
    .where(
      and(
        eq(lmAccountsCache.userId, userId),
        eq(lmAccountsCache.type, 'credit'),
      ),
    )

  return rows.map(row => {
    const normalizedDebt = Math.max(0, Math.abs(row.balance))
    const peakFromRow = row.peakBalance ?? 0

    return {
      id: String(row.lmAccountId),
      lmAccountId: row.lmAccountId,
      name: row.name,
      balanceCents: normalizedDebt,
      creditLimitCents: row.creditLimit,
      aprDecimal: row.interestRate ?? 0,
      peakBalanceCents: Math.max(normalizedDebt, peakFromRow),
    }
  })
}
