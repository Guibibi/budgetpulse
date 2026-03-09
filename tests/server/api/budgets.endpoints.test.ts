import type Database from 'better-sqlite3'
import type { Mock } from 'vitest'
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

const USER_ID = 'user-budget'
const NOW = '2026-03-09T12:00:00.000Z'

describe('budget endpoints', () => {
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
    globalThis.getQuery = vi.fn().mockReturnValue({})
    globalThis.getRouterParam = vi.fn()
    globalThis.readBody = vi.fn()

    await db.insert(users).values({
      id: USER_ID,
      name: 'Budget User',
      email: 'budget@example.com',
      passwordHash: 'hash',
      createdAt: NOW,
    })

    await db.insert(accounts).values({
      id: 'acct-1',
      userId: USER_ID,
      name: 'Checking',
      type: 'checking',
      balance: 0,
      visibility: 'private',
      createdAt: NOW,
    })

    await db.insert(categories).values([
      {
        id: 'cat-groceries',
        userId: USER_ID,
        name: 'Groceries',
        budgetAmount: 30000,
        isEssential: true,
      },
      {
        id: 'cat-dining',
        userId: USER_ID,
        name: 'Dining',
        budgetAmount: 10000,
        isEssential: false,
      },
      {
        id: 'cat-travel',
        userId: USER_ID,
        name: 'Travel',
        budgetAmount: 0,
        isEssential: false,
      },
    ])

    await db.insert(transactions).values([
      {
        id: 'txn-1',
        accountId: 'acct-1',
        categoryId: 'cat-groceries',
        amount: -5000,
        description: 'Fresh Market',
        date: '2026-03-05',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
      {
        id: 'txn-2',
        accountId: 'acct-1',
        categoryId: 'cat-groceries',
        amount: -2500,
        description: 'Neighborhood Grocery',
        date: '2026-03-08',
        isRecurring: false,
        isPending: true,
        simplefinId: 'sf-2',
        createdAt: NOW,
      },
      {
        id: 'txn-3',
        accountId: 'acct-1',
        categoryId: 'cat-dining',
        amount: -12000,
        description: 'Restaurant',
        date: '2026-03-10',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
      {
        id: 'txn-4',
        accountId: 'acct-1',
        categoryId: null,
        amount: -3300,
        description: 'Unknown Charge',
        date: '2026-03-12',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
      {
        id: 'txn-5',
        accountId: 'acct-1',
        categoryId: 'cat-travel',
        amount: -4000,
        description: 'Train Ticket',
        date: '2026-03-15',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
      {
        id: 'txn-6',
        accountId: 'acct-1',
        categoryId: 'cat-dining',
        amount: -8000,
        description: 'Lunch',
        date: '2026-02-10',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
      {
        id: 'txn-7',
        accountId: 'acct-1',
        categoryId: 'cat-dining',
        amount: -7000,
        description: 'Cafe',
        date: '2026-01-15',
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

  it('returns monthly summary totals and category breakdown', async () => {
    ;(globalThis.getQuery as Mock).mockReturnValue({ month: '2026-03' })

    const { default: handler } = await import('../../../server/api/budgets/summary.get')
    const result = await handler({} as never)

    expect(result.month).toBe('2026-03')
    expect(result.totalBudgeted).toBe(400)
    expect(result.totalSpent).toBe(235)
    expect(result.totalUncategorized).toBe(33)
    expect(result.uncategorizedCount).toBe(1)
    expect(result.categories).toHaveLength(3)

    const dining = result.categories.find((category: { id: string }) => category.id === 'cat-dining')
    expect(dining).toMatchObject({
      budgetAmount: 100,
      spent: 120,
      remaining: -20,
      transactionCount: 1,
    })
  })

  it('returns category detail with matching transactions sorted newest first', async () => {
    ;(globalThis.getQuery as Mock).mockReturnValue({ month: '2026-03' })
    ;(globalThis.getRouterParam as Mock).mockReturnValue('cat-groceries')

    const { default: handler } = await import('../../../server/api/budgets/[categoryId].get')
    const result = await handler({} as never)

    expect(result.category).toMatchObject({
      id: 'cat-groceries',
      budgetAmount: 300,
      isEssential: true,
    })
    expect(result.spent).toBe(75)
    expect(result.remaining).toBe(225)
    expect(result.transactions).toHaveLength(2)
    expect(result.transactions[0]).toMatchObject({
      id: 'txn-2',
      amount: 25,
      isPending: true,
      isSimplefinSynced: true,
    })
  })

  it('returns chronological history for requested month window', async () => {
    ;(globalThis.getQuery as Mock).mockReturnValue({ months: '3' })

    const { default: handler } = await import('../../../server/api/budgets/history.get')
    const result = await handler({} as never)

    expect(result.months).toEqual([
      { month: '2026-01', totalBudgeted: 400, totalSpent: 70 },
      { month: '2026-02', totalBudgeted: 400, totalSpent: 80 },
      { month: '2026-03', totalBudgeted: 400, totalSpent: 235 },
    ])
  })

  it('returns smart budget suggestions from trailing 3 months', async () => {
    const { default: handler } = await import('../../../server/api/budgets/suggestions.get')
    const result = await handler({} as never)

    expect(result.suggestions.length).toBeGreaterThan(0)

    const dining = result.suggestions.find((row: { categoryId: string }) => row.categoryId === 'cat-dining')
    expect(dining).toMatchObject({
      avgMonthlySpend: 90,
      realisticBudget: 90,
      stretchBudget: 80,
      monthsOfData: 3,
    })

    const travel = result.suggestions.find((row: { categoryId: string }) => row.categoryId === 'cat-travel')
    expect(travel).toMatchObject({
      realisticBudget: 40,
      currentBudget: 0,
    })
  })

  it('rejects invalid month query in summary', async () => {
    ;(globalThis.getQuery as Mock).mockReturnValue({ month: '2026-13' })

    const { default: handler } = await import('../../../server/api/budgets/summary.get')
    await expect(handler({} as never)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'month must be in YYYY-MM format',
    })
  })
})
