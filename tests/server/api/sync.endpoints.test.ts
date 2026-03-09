import { eq } from 'drizzle-orm'
import type Database from 'better-sqlite3'
import type { Mock } from 'vitest'
import { createTestDb } from '../../helpers/test-db'
import { accounts, simplefinConnections, users } from '../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
  syncUser: vi.fn(),
}))

vi.mock('../../../server/utils/db', () => ({
  useDB: mocks.useDB,
}))

vi.mock('../../../server/utils/sync-engine', () => ({
  syncUser: mocks.syncUser,
}))

const USER_ID = 'user-1'
const NOW = '2026-03-09T12:00:00.000Z'

describe('sync endpoints', () => {
  let sqlite: Database
  let db: ReturnType<typeof createTestDb>['db']

  beforeEach(async () => {
    vi.resetModules()
    mocks.syncUser.mockReset()

    const testDb = createTestDb()
    sqlite = testDb.sqlite
    db = testDb.db

    mocks.useDB.mockReturnValue(db)

    globalThis.requireUserSession = vi.fn().mockResolvedValue({ user: { id: USER_ID } })
    globalThis.getUserSession = vi.fn().mockResolvedValue({ user: { id: USER_ID } })
    globalThis.readBody = vi.fn()

    await db.insert(users).values({
      id: USER_ID,
      name: 'Test User',
      email: 'test@example.com',
      passwordHash: 'hash',
      createdAt: NOW,
    })
  })

  afterEach(() => {
    sqlite.close()
  })

  it('maps an existing account and triggers an automatic sync', async () => {
    await db.insert(accounts).values({
      id: 'acct-1',
      userId: USER_ID,
      name: 'Checking',
      type: 'checking',
      balance: 0,
      visibility: 'private',
      createdAt: NOW,
    })

    ;(globalThis.readBody as Mock).mockResolvedValue({
      simplefinAccountId: 'sf-1',
      budgetpulseAccountId: 'acct-1',
    })

    mocks.syncUser.mockResolvedValue({
      synced: 2,
      updated: 0,
      skipped: 1,
      categorized: 1,
    })

    const { default: handler } = await import('../../../server/api/sync/map.post')
    const result = await handler({} as never)

    expect(mocks.syncUser).toHaveBeenCalledWith(USER_ID)
    expect(result.syncTriggered).toBe(true)
    expect(result.syncError).toBeNull()

    const updated = await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, 'acct-1'))
      .get()

    expect(updated?.simplefinId).toBe('sf-1')
  })

  it('maps an existing account without triggering sync when skipSync=true', async () => {
    await db.insert(accounts).values({
      id: 'acct-skip',
      userId: USER_ID,
      name: 'Savings',
      type: 'savings',
      balance: 0,
      visibility: 'private',
      createdAt: NOW,
    })

    ;(globalThis.readBody as Mock).mockResolvedValue({
      simplefinAccountId: 'sf-skip',
      budgetpulseAccountId: 'acct-skip',
      skipSync: true,
    })

    const { default: handler } = await import('../../../server/api/sync/map.post')
    const result = await handler({} as never)

    expect(mocks.syncUser).not.toHaveBeenCalled()
    expect(result.syncTriggered).toBe(false)
    expect(result.syncError).toBeNull()

    const updated = await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, 'acct-skip'))
      .get()

    expect(updated?.simplefinId).toBe('sf-skip')
  })

  it('unmaps an account by simplefinAccountId', async () => {
    await db.insert(accounts).values({
      id: 'acct-2',
      userId: USER_ID,
      name: 'Credit Card',
      type: 'credit_card',
      balance: -1000,
      simplefinId: 'sf-2',
      visibility: 'private',
      createdAt: NOW,
    })

    ;(globalThis.readBody as Mock).mockResolvedValue({
      simplefinAccountId: 'sf-2',
    })

    const { default: handler } = await import('../../../server/api/sync/unmap.post')
    const result = await handler({} as never)

    expect(result).toEqual({
      success: true,
      accountId: 'acct-2',
      simplefinAccountId: 'sf-2',
    })

    const updated = await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, 'acct-2'))
      .get()

    expect(updated?.simplefinId).toBeNull()
  })

  it('marks connection as syncing and returns sync result for /sync/now', async () => {
    await db.insert(simplefinConnections).values({
      id: 'conn-1',
      userId: USER_ID,
      accessUrl: 'enc-url',
      syncStatus: 'idle',
      createdAt: NOW,
    })

    const syncResult = {
      synced: 3,
      updated: 1,
      skipped: 4,
      categorized: 2,
    }
    mocks.syncUser.mockResolvedValue(syncResult)

    const { default: handler } = await import('../../../server/api/sync/now.post')
    const result = await handler({} as never)

    expect(result).toEqual(syncResult)

    const connection = await db
      .select()
      .from(simplefinConnections)
      .where(eq(simplefinConnections.id, 'conn-1'))
      .get()

    expect(connection?.syncStatus).toBe('syncing')
  })
})
