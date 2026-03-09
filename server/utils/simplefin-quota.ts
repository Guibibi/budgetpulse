import { randomUUID } from 'node:crypto'
import { and, asc, count, eq, gte, lt } from 'drizzle-orm'
import { simplefinRequestLog } from '../database/schema'
import { useDB } from './db'

const REQUESTS_PER_DAY = 24
const WINDOW_MS = 24 * 60 * 60 * 1000

export type SimpleFinQuotaScope =
  | { endpoint: 'accounts' }
  | { endpoint: 'account', accountId: string }

export class SimpleFinQuotaExceededError extends Error {
  readonly retryAt: Date
  readonly limit: number

  constructor(retryAt: Date, limit: number) {
    super(`SimpleFIN quota reached (${limit} requests/24h). Retry after ${retryAt.toISOString()}.`)
    this.name = 'SimpleFinQuotaExceededError'
    this.retryAt = retryAt
    this.limit = limit
  }
}

export async function consumeSimpleFinQuota(connectionId: string, scope: SimpleFinQuotaScope) {
  const db = useDB()
  const now = new Date()
  const nowIso = now.toISOString()
  const cutoffIso = new Date(now.getTime() - WINDOW_MS).toISOString()

  db.transaction((tx) => {
    // Keep log bounded while preserving all rows needed for rolling-window checks.
    tx
      .delete(simplefinRequestLog)
      .where(
        and(
          eq(simplefinRequestLog.connectionId, connectionId),
          lt(simplefinRequestLog.requestedAt, cutoffIso),
        ),
      )
      .run()

    const scopeWhere =
      scope.endpoint === 'accounts'
        ? and(
            eq(simplefinRequestLog.connectionId, connectionId),
            eq(simplefinRequestLog.endpoint, 'accounts'),
          )
        : and(
            eq(simplefinRequestLog.connectionId, connectionId),
            eq(simplefinRequestLog.endpoint, 'account'),
            eq(simplefinRequestLog.accountId, scope.accountId),
          )

    const current = tx
      .select({ value: count() })
      .from(simplefinRequestLog)
      .where(and(scopeWhere, gte(simplefinRequestLog.requestedAt, cutoffIso)))
      .get()
    const used = current?.value ?? 0

    if (used >= REQUESTS_PER_DAY) {
      const oldest = tx
        .select({ requestedAt: simplefinRequestLog.requestedAt })
        .from(simplefinRequestLog)
        .where(and(scopeWhere, gte(simplefinRequestLog.requestedAt, cutoffIso)))
        .orderBy(asc(simplefinRequestLog.requestedAt))
        .limit(1)
        .get()

      const retryAt = oldest
        ? new Date(new Date(oldest.requestedAt).getTime() + WINDOW_MS)
        : new Date(now.getTime() + 60 * 60 * 1000)

      throw new SimpleFinQuotaExceededError(retryAt, REQUESTS_PER_DAY)
    }

    tx
      .insert(simplefinRequestLog)
      .values({
        id: randomUUID(),
        connectionId,
        endpoint: scope.endpoint,
        accountId: scope.endpoint === 'account' ? scope.accountId : null,
        requestedAt: nowIso,
      })
      .run()
  })
}
