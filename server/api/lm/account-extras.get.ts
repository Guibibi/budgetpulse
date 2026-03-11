import { and, eq } from 'drizzle-orm'
import { lmAccountExtras, lmAccountsCache } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const rows = await db
    .select({
      lmAccountId: lmAccountsCache.lmAccountId,
      accountName: lmAccountsCache.name,
      balance: lmAccountsCache.balance,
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
        eq(lmAccountsCache.userId, sessionUser.id),
        eq(lmAccountsCache.type, 'credit'),
      ),
    )

  return rows
    .sort((a, b) => b.balance - a.balance || a.accountName.localeCompare(b.accountName))
    .map(row => ({
      lmAccountId: row.lmAccountId,
      accountName: row.accountName,
      balance: row.balance / 100,
      interestRate: row.interestRate,
      peakBalance: row.peakBalance == null ? null : row.peakBalance / 100,
    }))
})
