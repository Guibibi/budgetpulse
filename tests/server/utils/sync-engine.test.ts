import { eq } from 'drizzle-orm'
import type Database from 'better-sqlite3'
import { createTestDb } from '../../helpers/test-db'
import {
  accounts,
  categories,
  subscriptions,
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

  it('does not treat pending charges as subscription matches until they post', async () => {
    await db.insert(accounts).values({
      id: 'acct-mapped-pending',
      userId: USER_ID,
      name: 'Mapped Pending Account',
      type: 'checking',
      balance: 0,
      simplefinId: 'sf-acct-pending',
      visibility: 'private',
      createdAt: NOW,
    })

    await db.insert(subscriptions).values({
      id: 'sub-pending',
      userId: USER_ID,
      householdId: null,
      name: 'ADOBE CC',
      amount: 2099,
      frequency: 'monthly',
      annualCost: 25188,
      categoryId: null,
      accountId: 'acct-mapped-pending',
      nextBilling: null,
      lastSeen: '2025-12-01',
      status: 'cancelled',
      autoDetected: false,
      notes: null,
      createdAt: NOW,
    })

    mocks.categorize.mockResolvedValue(null)
    mocks.fetchAccounts
      .mockResolvedValueOnce({
        accounts: [
          {
            id: 'sf-acct-pending',
            name: 'Checking',
            org: { domain: 'bank.example' },
            currency: 'USD',
            balance: '20.00',
            transactions: [
              {
                id: 'sf-pending-zombie',
                posted: 1771459200,
                amount: '-20.99',
                description: 'ADOBE CC 1122',
                pending: true,
              },
            ],
          },
        ],
      })
      .mockResolvedValueOnce({
        accounts: [
          {
            id: 'sf-acct-pending',
            name: 'Checking',
            org: { domain: 'bank.example' },
            currency: 'USD',
            balance: '18.00',
            transactions: [
              {
                id: 'sf-pending-zombie',
                posted: 1771459200,
                amount: '-20.99',
                description: 'ADOBE CC 1122',
                pending: false,
              },
            ],
          },
        ],
      })

    const { syncUser } = await import('../../../server/utils/sync-engine')
    const firstSync = await syncUser(USER_ID)
    expect(firstSync).toEqual({
      synced: 1,
      updated: 0,
      skipped: 0,
      categorized: 0,
    })

    const afterPending = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.id, 'sub-pending'))
      .get()
    expect(afterPending?.status).toBe('cancelled')
    expect(afterPending?.lastSeen).toBe('2025-12-01')

    const secondSync = await syncUser(USER_ID)
    expect(secondSync).toEqual({
      synced: 0,
      updated: 1,
      skipped: 0,
      categorized: 0,
    })

    const afterPosted = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.id, 'sub-pending'))
      .get()
    expect(afterPosted?.status).toBe('active')
    expect(afterPosted?.lastSeen).toBe('2026-02-19')
    expect(afterPosted?.notes).toContain('Zombie charge detected on 2026-02-19')
  })

  it('uses a 90-day backfill when mapped accounts have no previously synced transactions', async () => {
    await db
      .update(simplefinConnections)
      .set({ lastSyncedAt: '2026-03-09T10:00:00.000Z' })
      .where(eq(simplefinConnections.id, 'conn-sync'))

    await db.insert(accounts).values({
      id: 'acct-mapped-3',
      userId: USER_ID,
      name: 'Mapped Savings',
      type: 'savings',
      balance: 0,
      simplefinId: 'sf-acct-3',
      visibility: 'private',
      createdAt: NOW,
    })

    mocks.fetchAccounts.mockResolvedValue({
      accounts: [
        {
          id: 'sf-acct-3',
          name: 'Savings',
          org: { domain: 'bank.example' },
          currency: 'USD',
          balance: '20.00',
          transactions: [],
        },
      ],
    })

    const { syncUser } = await import('../../../server/utils/sync-engine')
    await syncUser(USER_ID)

    expect(mocks.fetchAccounts).toHaveBeenCalledTimes(1)
    const startDate = mocks.fetchAccounts.mock.calls[0][0] as Date | undefined
    expect(startDate).toBeInstanceOf(Date)

    const now = Date.now()
    const diffDays = (now - startDate!.getTime()) / (24 * 60 * 60 * 1000)
    expect(diffDays).toBeGreaterThan(89.9)
    expect(diffDays).toBeLessThan(90.1)
  })

  it('uses a 90-day backfill when latest synced transaction is stale', async () => {
    await db
      .update(simplefinConnections)
      .set({ lastSyncedAt: '2026-03-09T10:00:00.000Z' })
      .where(eq(simplefinConnections.id, 'conn-sync'))

    await db.insert(accounts).values({
      id: 'acct-mapped-4',
      userId: USER_ID,
      name: 'Mapped Old Data',
      type: 'checking',
      balance: 0,
      simplefinId: 'sf-acct-4',
      visibility: 'private',
      createdAt: NOW,
    })

    await db.insert(transactions).values({
      id: 'txn-old',
      accountId: 'acct-mapped-4',
      amount: -1234,
      description: 'Old synced txn',
      date: '2026-01-15',
      simplefinId: 'sf-txn-old',
      isPending: false,
      isRecurring: false,
      createdAt: NOW,
    })

    mocks.fetchAccounts.mockResolvedValue({
      accounts: [
        {
          id: 'sf-acct-4',
          name: 'Old Data',
          org: { domain: 'bank.example' },
          currency: 'USD',
          balance: '0.00',
          transactions: [],
        },
      ],
    })

    const { syncUser } = await import('../../../server/utils/sync-engine')
    await syncUser(USER_ID)

    expect(mocks.fetchAccounts).toHaveBeenCalledTimes(1)
    const startDate = mocks.fetchAccounts.mock.calls[0][0] as Date | undefined
    expect(startDate).toBeInstanceOf(Date)

    const now = Date.now()
    const diffDays = (now - startDate!.getTime()) / (24 * 60 * 60 * 1000)
    expect(diffDays).toBeGreaterThan(89.9)
    expect(diffDays).toBeLessThan(90.1)
  })

  it('updates subscription lastSeen and revives cancelled subscriptions on matching synced charges', async () => {
    await db.insert(accounts).values({
      id: 'acct-mapped-subs',
      userId: USER_ID,
      name: 'Mapped Subs Account',
      type: 'checking',
      balance: 0,
      simplefinId: 'sf-acct-subs',
      visibility: 'private',
      createdAt: NOW,
    })

    await db.insert(subscriptions).values([
      {
        id: 'sub-active',
        userId: USER_ID,
        householdId: null,
        name: 'NETFLIX',
        amount: 1599,
        frequency: 'monthly',
        annualCost: 19188,
        categoryId: null,
        accountId: 'acct-mapped-subs',
        nextBilling: null,
        lastSeen: '2026-01-10',
        status: 'active',
        autoDetected: false,
        notes: null,
        createdAt: NOW,
      },
      {
        id: 'sub-cancelled',
        userId: USER_ID,
        householdId: null,
        name: 'ADOBE CC',
        amount: 2099,
        frequency: 'monthly',
        annualCost: 25188,
        categoryId: null,
        accountId: 'acct-mapped-subs',
        nextBilling: null,
        lastSeen: '2025-12-01',
        status: 'cancelled',
        autoDetected: false,
        notes: null,
        createdAt: NOW,
      },
    ])

    mocks.categorize.mockResolvedValue(null)
    mocks.fetchAccounts.mockResolvedValue({
      accounts: [
        {
          id: 'sf-acct-subs',
          name: 'Checking',
          org: { domain: 'bank.example' },
          currency: 'USD',
          balance: '75.00',
          transactions: [
            {
              id: 'sf-sub-txn-1',
              posted: 1770595200,
              amount: '-15.99',
              description: 'NETFLIX.COM CA',
              pending: false,
            },
            {
              id: 'sf-sub-txn-2',
              posted: 1770681600,
              amount: '-20.99',
              description: 'ADOBE CC 1122',
              pending: false,
            },
          ],
        },
      ],
    })

    const { syncUser } = await import('../../../server/utils/sync-engine')
    await syncUser(USER_ID)

    const activeSub = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.id, 'sub-active'))
      .get()

    const revivedSub = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.id, 'sub-cancelled'))
      .get()

    expect(activeSub?.lastSeen).toBe('2026-02-09')
    expect(activeSub?.status).toBe('active')
    expect(activeSub?.nextBilling).toBe('2026-03-09')

    expect(revivedSub?.lastSeen).toBe('2026-02-10')
    expect(revivedSub?.status).toBe('active')
    expect(revivedSub?.notes).toContain('Zombie charge detected on 2026-02-10')
  })
})
