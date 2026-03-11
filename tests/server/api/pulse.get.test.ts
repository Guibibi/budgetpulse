import type Database from 'better-sqlite3'
import { createTestDb } from '../../helpers/test-db'
import {
  lmAccountsCache,
  lmCategoriesCache,
  lmConnections,
  lmRecurringCache,
  savingsBuckets,
  users,
} from '../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
  ensureWarmLMCache: vi.fn(),
  getConnectedLunchMoneyClient: vi.fn(),
}))

vi.mock('../../../server/utils/db', () => ({
  useDB: mocks.useDB,
}))

vi.mock('../../../server/utils/lm-cache', () => ({
  LMConnectionMissingError: class LMConnectionMissingError extends Error {},
  ensureWarmLMCache: mocks.ensureWarmLMCache,
  getConnectedLunchMoneyClient: mocks.getConnectedLunchMoneyClient,
}))

const USER_ID = 'user-pulse'
const NOW = '2026-03-09T12:00:00.000Z'

describe('GET /api/pulse', () => {
  let sqlite: Database
  let db: ReturnType<typeof createTestDb>['db']

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    vi.resetModules()

    const testDb = createTestDb()
    sqlite = testDb.sqlite
    db = testDb.db

    mocks.useDB.mockReturnValue(db)
    mocks.ensureWarmLMCache.mockResolvedValue(null)
    mocks.getConnectedLunchMoneyClient.mockResolvedValue({
      client: {
        getTransactions: vi.fn().mockResolvedValue([
          {
            id: 1,
            amount: '25.00',
            date: '2026-03-08',
            payee: 'Pending coffee',
            category_id: 315174,
            status: 'unreviewed',
            is_pending: true,
            manual_account_id: null,
            plaid_account_id: 119807,
          },
          {
            id: 2,
            amount: '-10.00',
            date: '2026-03-08',
            payee: 'Pending refund',
            category_id: null,
            status: 'unreviewed',
            is_pending: true,
            manual_account_id: null,
            plaid_account_id: 119807,
          },
        ]),
        getBudgetSummary: vi.fn().mockResolvedValue({
          aligned: true,
          categories: [
            {
              category_id: 315174,
              totals: {
                other_activity: 50,
                recurring_activity: 0,
                budgeted: 200,
                available: 150,
                recurring_remaining: 0,
                recurring_expected: 0,
              },
            },
          ],
        }),
      },
    })

    globalThis.requireUserSession = vi.fn().mockResolvedValue({ user: { id: USER_ID } })

    await db.insert(users).values({
      id: USER_ID,
      name: 'Pulse User',
      email: 'pulse@example.com',
      passwordHash: 'hash',
      createdAt: NOW,
    })
  })

  afterEach(() => {
    sqlite.close()
    vi.useRealTimers()
  })

  it('returns disconnected payload when Lunch Money is not connected', async () => {
    const { default: handler } = await import('../../../server/api/pulse.get')
    const result = await handler({} as never)

    expect(result.connected).toBe(false)
    expect(result.pulse).toBe(0)
    expect(result.breakdown.checkingBalance).toBe(0)
  })

  it('returns pulse calculated from Lunch Money cache and live pending/budget data', async () => {
    await db.insert(lmConnections).values({
      id: 'lm-conn-1',
      userId: USER_ID,
      apiKeyEncrypted: 'encrypted-key',
      lmUserName: 'Pulse User',
      lmUserEmail: 'pulse@example.com',
      lastSyncedAt: NOW,
      syncStatus: 'idle',
      errorMessage: null,
      createdAt: NOW,
    })

    await db.insert(lmAccountsCache).values([
      {
        lmAccountId: 101,
        userId: USER_ID,
        name: 'Checking',
        type: 'cash',
        balance: 50000,
        currency: 'usd',
        institutionName: 'Bank',
        creditLimit: null,
        isPlaid: true,
        lastUpdated: NOW,
      },
      {
        lmAccountId: 202,
        userId: USER_ID,
        name: 'Visa',
        type: 'credit',
        balance: 30000,
        currency: 'usd',
        institutionName: 'Card Bank',
        creditLimit: 100000,
        isPlaid: true,
        lastUpdated: NOW,
      },
    ])

    await db.insert(lmRecurringCache).values({
      lmRecurringId: 1,
      userId: USER_ID,
      payee: 'Rent',
      amount: 10000,
      currency: 'usd',
      cadence: 'monthly',
      nextDate: '2026-03-15',
      categoryId: 315174,
      lastUpdated: NOW,
    })

    await db.insert(lmCategoriesCache).values({
      lmCategoryId: 315174,
      userId: USER_ID,
      name: 'Dining',
      isIncome: false,
      isGroup: false,
      groupId: null,
      lastUpdated: NOW,
    })

    await db.insert(savingsBuckets).values({
      id: 'bucket-1',
      userId: USER_ID,
      name: 'Emergency',
      targetAmount: 100000,
      currentAmount: 10000,
      monthlyContribution: 2000,
      priority: 1,
      status: 'active',
      createdAt: NOW,
    })

    const { default: handler } = await import('../../../server/api/pulse.get')
    const result = await handler({} as never)

    expect(result.connected).toBe(true)
    expect(result.pulse).toBe(345)
    expect(result.breakdown).toMatchObject({
      checkingBalance: 500,
      upcomingBills: 100,
      minDebtPayments: 10,
      savingsContributions: 20,
      pendingTransactions: 25,
      debtCardCount: 1,
      savingsBucketCount: 1,
    })
    expect(result.budgetStatus).toMatchObject({
      totalBudgeted: 200,
      totalSpent: 50,
      percentUsed: 25,
    })
  })
})
