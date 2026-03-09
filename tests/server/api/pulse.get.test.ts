import type Database from 'better-sqlite3'
import { createTestDb } from '../../helpers/test-db'
import {
  accounts,
  categories,
  transactions,
  users,
} from '../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
}))

vi.mock('../../../server/utils/db', () => ({
  useDB: mocks.useDB,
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

    globalThis.requireUserSession = vi.fn().mockResolvedValue({ user: { id: USER_ID } })

    await db.insert(users).values({
      id: USER_ID,
      name: 'Pulse User',
      email: 'pulse@example.com',
      passwordHash: 'hash',
      createdAt: NOW,
    })

    await db.insert(accounts).values({
      id: 'acct-1',
      userId: USER_ID,
      name: 'Checking',
      type: 'checking',
      balance: 50000,
      visibility: 'private',
      createdAt: NOW,
    })

    await db.insert(categories).values([
      {
        id: 'cat-1',
        userId: USER_ID,
        name: 'Groceries',
        budgetAmount: 30000,
        isEssential: true,
      },
      {
        id: 'cat-2',
        userId: USER_ID,
        name: 'Dining',
        budgetAmount: 20000,
        isEssential: false,
      },
    ])

    await db.insert(transactions).values([
      {
        id: 'txn-1',
        accountId: 'acct-1',
        categoryId: 'cat-1',
        amount: -5000,
        description: 'Store',
        date: '2026-03-05',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
      {
        id: 'txn-2',
        accountId: 'acct-1',
        categoryId: null,
        amount: -3000,
        description: 'Uncategorized',
        date: '2026-03-06',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
    ])
  })

  afterEach(() => {
    sqlite.close()
    vi.useRealTimers()
  })

  it('returns budget status in pulse response', async () => {
    const { default: handler } = await import('../../../server/api/pulse.get')
    const result = await handler({} as never)

    expect(result.budgetStatus).toMatchObject({
      totalBudgeted: 500,
      totalSpent: 50,
      percentUsed: 10,
    })
  })
})
