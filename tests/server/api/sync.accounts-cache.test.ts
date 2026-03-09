import type Database from 'better-sqlite3'
import { createTestDb } from '../../helpers/test-db'
import { accounts, simplefinConnections, users } from '../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
  decrypt: vi.fn(),
  consumeSimpleFinQuota: vi.fn(),
  fetchAccounts: vi.fn(),
}))

vi.mock('../../../server/utils/db', () => ({
  useDB: mocks.useDB,
}))

vi.mock('../../../server/utils/crypto', () => ({
  decrypt: mocks.decrypt,
}))

vi.mock('../../../server/utils/simplefin-quota', () => ({
  consumeSimpleFinQuota: mocks.consumeSimpleFinQuota,
  SimpleFinQuotaExceededError: class extends Error {},
}))

vi.mock('../../../server/utils/simplefin', () => ({
  SimpleFinClient: class {
    async fetchAccounts() {
      return mocks.fetchAccounts()
    }
  },
}))

const USER_ID = 'user-cache-1'
const CONNECTION_ID = 'conn-cache-1'
const NOW = '2026-03-09T12:00:00.000Z'

describe('/api/sync/accounts cache', () => {
  let sqlite: Database
  let db: ReturnType<typeof createTestDb>['db']

  beforeEach(async () => {
    vi.resetModules()
    mocks.decrypt.mockReset()
    mocks.useDB.mockReset()
    mocks.consumeSimpleFinQuota.mockReset()
    mocks.fetchAccounts.mockReset()

    const testDb = createTestDb()
    sqlite = testDb.sqlite
    db = testDb.db

    mocks.useDB.mockReturnValue(db)
    mocks.decrypt.mockReturnValue('https://user:pass@bridge.example')
    mocks.consumeSimpleFinQuota.mockResolvedValue(undefined)
    mocks.fetchAccounts.mockResolvedValue({
      accounts: [{
        id: 'sf-cache-1',
        name: 'Primary Checking',
        org: { domain: 'bank.example', name: 'Example Bank' },
        currency: 'USD',
        balance: '1234.56',
        'balance-date': 0,
        transactions: [],
      }],
    })

    globalThis.requireUserSession = vi.fn().mockResolvedValue({ user: { id: USER_ID } })

    await db.insert(users).values({
      id: USER_ID,
      name: 'Cache Tester',
      email: 'cache@example.com',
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

  it('reuses cached SimpleFIN data for 15 minutes while recalculating mapping from DB', async () => {
    const { default: handler } = await import('../../../server/api/sync/accounts.get')

    const first = await handler({} as never)
    expect(first).toHaveLength(1)
    expect(first[0].id).toBe('sf-cache-1')
    expect(first[0].mapped).toBe(false)
    expect(mocks.consumeSimpleFinQuota).toHaveBeenCalledTimes(1)
    expect(mocks.fetchAccounts).toHaveBeenCalledTimes(1)

    await db.insert(accounts).values({
      id: 'acct-cache-1',
      userId: USER_ID,
      name: 'Mapped Account',
      type: 'checking',
      balance: 0,
      simplefinId: 'sf-cache-1',
      visibility: 'private',
      createdAt: NOW,
    })

    const second = await handler({} as never)
    expect(second).toHaveLength(1)
    expect(second[0].mapped).toBe(true)
    expect(second[0].mappedAccountId).toBe('acct-cache-1')
    expect(mocks.consumeSimpleFinQuota).toHaveBeenCalledTimes(1)
    expect(mocks.fetchAccounts).toHaveBeenCalledTimes(1)
  })
})
