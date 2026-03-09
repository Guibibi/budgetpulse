import type Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import { createTestDb } from '../../helpers/test-db'
import { simplefinConnections, simplefinRequestLog, users } from '../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
}))

vi.mock('../../../server/utils/db', () => ({
  useDB: mocks.useDB,
}))

const USER_ID = 'user-quota'
const CONNECTION_ID = 'conn-quota'
const NOW = '2026-03-09T12:00:00.000Z'

describe('simplefin quota', () => {
  let sqlite: Database
  let db: ReturnType<typeof createTestDb>['db']

  beforeEach(async () => {
    vi.resetModules()

    const testDb = createTestDb()
    sqlite = testDb.sqlite
    db = testDb.db

    mocks.useDB.mockReturnValue(db)

    await db.insert(users).values({
      id: USER_ID,
      name: 'Quota User',
      email: 'quota@example.com',
      passwordHash: 'hash',
      createdAt: NOW,
    })

    await db.insert(simplefinConnections).values({
      id: CONNECTION_ID,
      userId: USER_ID,
      accessUrl: 'enc-url',
      syncStatus: 'idle',
      createdAt: NOW,
    })
  })

  afterEach(() => {
    sqlite.close()
  })

  it('allows up to 24 /accounts requests per rolling 24h window', async () => {
    const { consumeSimpleFinQuota, SimpleFinQuotaExceededError } = await import('../../../server/utils/simplefin-quota')

    for (let i = 0; i < 24; i++) {
      await consumeSimpleFinQuota(CONNECTION_ID, { endpoint: 'accounts' })
    }

    await expect(
      consumeSimpleFinQuota(CONNECTION_ID, { endpoint: 'accounts' }),
    ).rejects.toBeInstanceOf(SimpleFinQuotaExceededError)

    const rows = await db
      .select()
      .from(simplefinRequestLog)
      .where(eq(simplefinRequestLog.connectionId, CONNECTION_ID))

    expect(rows).toHaveLength(24)
  })

  it('replenishes quota as old requests fall outside the 24h window', async () => {
    const { consumeSimpleFinQuota } = await import('../../../server/utils/simplefin-quota')

    const oldRequestedAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()

    for (let i = 0; i < 24; i++) {
      await db.insert(simplefinRequestLog).values({
        id: `old-${i}`,
        connectionId: CONNECTION_ID,
        endpoint: 'accounts',
        accountId: null,
        requestedAt: oldRequestedAt,
      })
    }

    await consumeSimpleFinQuota(CONNECTION_ID, { endpoint: 'accounts' })

    const rows = await db
      .select()
      .from(simplefinRequestLog)
      .where(eq(simplefinRequestLog.connectionId, CONNECTION_ID))

    expect(rows).toHaveLength(1)
  })

  it('tracks per-account quota independently for account-scoped requests', async () => {
    const { consumeSimpleFinQuota, SimpleFinQuotaExceededError } = await import('../../../server/utils/simplefin-quota')

    for (let i = 0; i < 24; i++) {
      await consumeSimpleFinQuota(CONNECTION_ID, { endpoint: 'account', accountId: 'acct-1' })
    }

    await consumeSimpleFinQuota(CONNECTION_ID, { endpoint: 'account', accountId: 'acct-2' })

    await expect(
      consumeSimpleFinQuota(CONNECTION_ID, { endpoint: 'account', accountId: 'acct-1' }),
    ).rejects.toBeInstanceOf(SimpleFinQuotaExceededError)
  })
})
