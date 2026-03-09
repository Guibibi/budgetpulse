import { eq } from 'drizzle-orm'
import type Database from 'better-sqlite3'
import { createTestDb } from '../../helpers/test-db'
import {
  accounts,
  categories,
  simplefinConnections,
  transactions,
  users,
} from '../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
  decrypt: vi.fn(),
  fetchAccounts: vi.fn(),
  loadRules: vi.fn(),
  categorize: vi.fn(),
}))

vi.mock('../../../server/utils/db', () => ({
  useDB: mocks.useDB,
}))

vi.mock('../../../server/utils/crypto', () => ({
  decrypt: mocks.decrypt,
}))

vi.mock('../../../server/utils/categorizer', () => ({
  loadRules: mocks.loadRules,
  categorize: mocks.categorize,
}))

vi.mock('../../../server/utils/simplefin', () => ({
  SimpleFinClient: class {
    async fetchAccounts(startDate?: Date) {
      return mocks.fetchAccounts(startDate)
    }
  },
}))

const USER_ID = 'user-sync'
const NOW = '2026-03-09T12:00:00.000Z'

describe('sync engine', () => {
  let sqlite: Database
  let db: ReturnType<typeof createTestDb>['db']

  beforeEach(async () => {
    vi.resetModules()
    mocks.decrypt.mockReset()
    mocks.fetchAccounts.mockReset()
    mocks.loadRules.mockReset()
    mocks.categorize.mockReset()

    const testDb = createTestDb()
    sqlite = testDb.sqlite
    db = testDb.db

    mocks.useDB.mockReturnValue(db)
    mocks.decrypt.mockReturnValue('https://user:pass@bridge.example')
    mocks.loadRules.mockResolvedValue([])

    await db.insert(users).values({
      id: USER_ID,
      name: 'Sync User',
      email: 'sync@example.com',
      passwordHash: 'hash',
      createdAt: NOW,
    })

    await db.insert(simplefinConnections).values({
      id: 'conn-sync',
      userId: USER_ID,
      accessUrl: 'encrypted-access-url',
      syncStatus: 'idle',
      createdAt: NOW,
    })
  })

  afterEach(() => {
    sqlite.close()
  })

  it('imports new transactions, updates balances, and categorizes matches', async () => {
    await db.insert(accounts).values({
      id: 'acct-mapped',
      userId: USER_ID,
      name: 'Mapped Checking',
      type: 'checking',
      balance: 0,
      simplefinId: 'sf-acct-1',
      visibility: 'private',
      createdAt: NOW,
    })

    await db.insert(categories).values({
      id: 'cat-food',
      userId: USER_ID,
      name: 'Food',
    })

    mocks.categorize.mockResolvedValue('cat-food')
    mocks.fetchAccounts.mockResolvedValue({
      accounts: [
        {
          id: 'sf-acct-1',
          name: 'Checking',
          org: { domain: 'bank.example' },
          currency: 'USD',
          balance: '100.50',
          transactions: [
            {
              id: 'sf-txn-1',
              posted: 1763164800,
              amount: '-12.34',
              description: 'COFFEE SHOP 123',
              payee: 'Coffee Shop',
              pending: false,
            },
          ],
        },
      ],
    })

    const { syncUser } = await import('../../../server/utils/sync-engine')
    const result = await syncUser(USER_ID)

    expect(result).toEqual({
      synced: 1,
      updated: 0,
      skipped: 0,
      categorized: 1,
    })

    const updatedAccount = await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, 'acct-mapped'))
      .get()
    expect(updatedAccount?.balance).toBe(10050)

    const syncedTxn = await db
      .select()
      .from(transactions)
      .where(eq(transactions.simplefinId, 'sf-txn-1'))
      .get()
    expect(syncedTxn?.description).toBe('Coffee Shop')
    expect(syncedTxn?.amount).toBe(-1234)
    expect(syncedTxn?.categoryId).toBe('cat-food')
    expect(syncedTxn?.isPending).toBe(false)

    const connection = await db
      .select()
      .from(simplefinConnections)
      .where(eq(simplefinConnections.id, 'conn-sync'))
      .get()
    expect(connection?.syncStatus).toBe('idle')
    expect(connection?.lastSyncedAt).toBeTruthy()
    expect(connection?.errorMessage).toBeNull()
  })

  it('updates pending transactions to posted without creating duplicates', async () => {
    await db.insert(accounts).values({
      id: 'acct-mapped-2',
      userId: USER_ID,
      name: 'Mapped Card',
      type: 'credit_card',
      balance: -5000,
      simplefinId: 'sf-acct-2',
      visibility: 'private',
      createdAt: NOW,
    })

    await db.insert(transactions).values({
      id: 'txn-existing',
      accountId: 'acct-mapped-2',
      amount: -1599,
      description: 'STREAMING SERVICE',
      date: '2026-03-01',
      simplefinId: 'sf-txn-2',
      isPending: true,
      isRecurring: false,
      createdAt: NOW,
    })

    mocks.categorize.mockResolvedValue(null)
    mocks.fetchAccounts.mockResolvedValue({
      accounts: [
        {
          id: 'sf-acct-2',
          name: 'Credit Card',
          org: { domain: 'bank.example' },
          currency: 'USD',
          balance: '-45.00',
          transactions: [
            {
              id: 'sf-txn-2',
              posted: 1763251200,
              amount: '-15.99',
              description: 'STREAMING SERVICE',
              pending: false,
            },
          ],
        },
      ],
    })

    const { syncUser } = await import('../../../server/utils/sync-engine')
    const result = await syncUser(USER_ID)

    expect(result).toEqual({
      synced: 0,
      updated: 1,
      skipped: 0,
      categorized: 0,
    })

    const txn = await db
      .select()
      .from(transactions)
      .where(eq(transactions.id, 'txn-existing'))
      .get()

    expect(txn?.isPending).toBe(false)

    const duplicateCount = await db
      .select()
      .from(transactions)
      .where(eq(transactions.simplefinId, 'sf-txn-2'))

    expect(duplicateCount).toHaveLength(1)
  })
})
