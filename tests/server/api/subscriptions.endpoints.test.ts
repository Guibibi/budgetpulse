import type Database from 'better-sqlite3'
import type { Mock } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { createTestDb } from '../../helpers/test-db'
import {
  accounts,
  categories,
  subscriptions,
  transactions,
  users,
} from '../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
}))

vi.mock('../../../server/utils/db', () => ({
  useDB: mocks.useDB,
}))

const USER_ID = 'user-subs'
const OTHER_USER_ID = 'user-other'
const NOW = '2026-03-09T12:00:00.000Z'

describe('subscription endpoints', () => {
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
    globalThis.readBody = vi.fn()
    globalThis.getQuery = vi.fn().mockReturnValue({})
    globalThis.getRouterParam = vi.fn()

    await db.insert(users).values({
      id: USER_ID,
      name: 'Sub User',
      email: 'sub@example.com',
      passwordHash: 'hash',
      createdAt: NOW,
    })

    await db.insert(users).values({
      id: OTHER_USER_ID,
      name: 'Other User',
      email: 'other@example.com',
      passwordHash: 'hash',
      createdAt: NOW,
    })

    await db.insert(accounts).values({
      id: 'acct-sub',
      userId: USER_ID,
      name: 'Primary Card',
      type: 'credit_card',
      balance: -1000,
      visibility: 'private',
      createdAt: NOW,
    })

    await db.insert(categories).values({
      id: 'cat-sub',
      userId: USER_ID,
      name: 'Entertainment',
    })

    await db.insert(categories).values({
      id: 'cat-other',
      userId: OTHER_USER_ID,
      name: 'Private Other Category',
    })
  })

  afterEach(() => {
    sqlite.close()
    vi.useRealTimers()
  })

  it('creates subscriptions and auto-marks stale rows during listing', async () => {
    ;(globalThis.readBody as Mock).mockResolvedValue({
      name: 'Netflix',
      amount: 15.99,
      frequency: 'monthly',
      accountId: 'acct-sub',
      categoryId: 'cat-sub',
      nextBilling: '2026-03-28',
    })

    const { default: createHandler } = await import('../../../server/api/subscriptions/index.post')
    const created = await createHandler({} as never)

    expect(created).toMatchObject({
      name: 'Netflix',
      amount: 15.99,
      annualCost: 191.88,
      status: 'active',
      autoDetected: false,
      accountName: 'Primary Card',
      categoryName: 'Entertainment',
    })

    await db.insert(subscriptions).values({
      id: 'stale-sub',
      userId: USER_ID,
      householdId: null,
      name: 'Old Service',
      amount: 1000,
      frequency: 'monthly',
      annualCost: 12000,
      categoryId: null,
      accountId: 'acct-sub',
      nextBilling: null,
      lastSeen: '2025-10-01',
      status: 'active',
      autoDetected: false,
      notes: null,
      createdAt: NOW,
    })

    const { default: listHandler } = await import('../../../server/api/subscriptions/index.get')
    const listed = await listHandler({} as never)

    expect(listed).toHaveLength(2)
    expect(listed[0].status).toBe('active')
    const stale = listed.find((item: { id: string }) => item.id === 'stale-sub')
    expect(stale?.status).toBe('stale')
  })

  it('rejects inaccessible categories in create, update, and confirm flows', async () => {
    ;(globalThis.readBody as Mock).mockResolvedValue({
      name: 'Hidden Category Sub',
      amount: 9.99,
      frequency: 'monthly',
      categoryId: 'cat-other',
    })

    const { default: createHandler } = await import('../../../server/api/subscriptions/index.post')
    await expect(createHandler({} as never)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: 'Category not found',
    })

    await db.insert(subscriptions).values({
      id: 'sub-cat-check',
      userId: USER_ID,
      householdId: null,
      name: 'Category Check Sub',
      amount: 999,
      frequency: 'monthly',
      annualCost: 11988,
      categoryId: null,
      accountId: 'acct-sub',
      nextBilling: null,
      lastSeen: null,
      status: 'active',
      autoDetected: false,
      notes: null,
      createdAt: NOW,
    })

    ;(globalThis.getRouterParam as Mock).mockReturnValue('sub-cat-check')
    ;(globalThis.readBody as Mock).mockResolvedValue({
      categoryId: 'cat-other',
    })

    const { default: updateHandler } = await import('../../../server/api/subscriptions/[id].put')
    await expect(updateHandler({} as never)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: 'Category not found',
    })

    ;(globalThis.readBody as Mock).mockResolvedValue({
      merchantName: 'NETFLIX',
      amount: 15.99,
      frequency: 'monthly',
      accountId: 'acct-sub',
      categoryId: 'cat-other',
    })

    const { default: confirmHandler } = await import('../../../server/api/subscriptions/confirm.post')
    await expect(confirmHandler({} as never)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: 'Category not found',
    })
  })

  it('updates and deletes subscriptions', async () => {
    await db.insert(subscriptions).values({
      id: 'sub-edit',
      userId: USER_ID,
      householdId: null,
      name: 'Music Service',
      amount: 999,
      frequency: 'monthly',
      annualCost: 11988,
      categoryId: null,
      accountId: 'acct-sub',
      nextBilling: null,
      lastSeen: '2026-02-10',
      status: 'active',
      autoDetected: false,
      notes: null,
      createdAt: NOW,
    })

    ;(globalThis.getRouterParam as Mock).mockReturnValue('sub-edit')
    ;(globalThis.readBody as Mock).mockResolvedValue({
      amount: 30,
      frequency: 'yearly',
      status: 'flagged',
      notes: 'Review yearly plan',
    })

    const { default: updateHandler } = await import('../../../server/api/subscriptions/[id].put')
    const updated = await updateHandler({} as never)

    expect(updated).toMatchObject({
      id: 'sub-edit',
      amount: 30,
      frequency: 'yearly',
      annualCost: 30,
      status: 'flagged',
      notes: 'Review yearly plan',
    })

    const { default: deleteHandler } = await import('../../../server/api/subscriptions/[id].delete')
    const deleted = await deleteHandler({} as never)

    expect(deleted).toEqual({ success: true })

    const removed = await db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.id, 'sub-edit'), eq(subscriptions.userId, USER_ID)))
      .get()

    expect(removed).toBeUndefined()
  })

  it('returns subscription summary totals and top subscriptions', async () => {
    await db.insert(subscriptions).values([
      {
        id: 'sub-a',
        userId: USER_ID,
        householdId: null,
        name: 'Stream+',
        amount: 1500,
        frequency: 'monthly',
        annualCost: 18000,
        categoryId: null,
        accountId: 'acct-sub',
        nextBilling: null,
        lastSeen: '2026-02-15',
        status: 'active',
        autoDetected: false,
        notes: null,
        createdAt: NOW,
      },
      {
        id: 'sub-b',
        userId: USER_ID,
        householdId: null,
        name: 'Cloud Storage',
        amount: 999,
        frequency: 'monthly',
        annualCost: 11988,
        categoryId: null,
        accountId: 'acct-sub',
        nextBilling: null,
        lastSeen: '2026-02-10',
        status: 'active',
        autoDetected: false,
        notes: null,
        createdAt: NOW,
      },
      {
        id: 'sub-c',
        userId: USER_ID,
        householdId: null,
        name: 'Old Trial',
        amount: 500,
        frequency: 'monthly',
        annualCost: 6000,
        categoryId: null,
        accountId: 'acct-sub',
        nextBilling: null,
        lastSeen: '2025-10-01',
        status: 'active',
        autoDetected: false,
        notes: null,
        createdAt: NOW,
      },
      {
        id: 'sub-d',
        userId: USER_ID,
        householdId: null,
        name: 'Paused Service',
        amount: 200,
        frequency: 'monthly',
        annualCost: 2400,
        categoryId: null,
        accountId: 'acct-sub',
        nextBilling: null,
        lastSeen: '2026-02-01',
        status: 'flagged',
        autoDetected: false,
        notes: null,
        createdAt: NOW,
      },
    ])

    const { default: summaryHandler } = await import('../../../server/api/subscriptions/summary.get')
    const summary = await summaryHandler({} as never)

    expect(summary.activeCount).toBe(2)
    expect(summary.flaggedCount).toBe(1)
    expect(summary.staleCount).toBe(1)
    expect(summary.totalAnnual).toBeCloseTo(299.88, 2)
    expect(summary.totalMonthly).toBeCloseTo(24.99, 2)
    expect(summary.topSubscriptions.map((item: { id: string }) => item.id)).toEqual(['sub-a', 'sub-b'])
  })

  it('detects recurring subscriptions and confirms suggestions', async () => {
    await db.insert(transactions).values([
      {
        id: 'txn-1',
        accountId: 'acct-sub',
        categoryId: null,
        amount: -1599,
        description: 'NETFLIX.COM 1234',
        date: '2025-10-10',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
      {
        id: 'txn-2',
        accountId: 'acct-sub',
        categoryId: null,
        amount: -1599,
        description: 'NETFLIX.COM 9988',
        date: '2025-11-10',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
      {
        id: 'txn-3',
        accountId: 'acct-sub',
        categoryId: null,
        amount: -1699,
        description: 'NETFLIX.COM 6622',
        date: '2025-12-10',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
    ])

    const { default: detectHandler } = await import('../../../server/api/subscriptions/detect.post')
    const detected = await detectHandler({} as never)

    expect(detected.suggestions.length).toBeGreaterThan(0)
    const netflix = detected.suggestions.find((row: { merchantName: string }) => row.merchantName.includes('NETFLIX'))

    expect(netflix).toMatchObject({
      frequency: 'monthly',
      accountId: 'acct-sub',
      occurrences: 3,
    })

    ;(globalThis.readBody as Mock).mockResolvedValue({
      merchantName: netflix.merchantName,
      amount: netflix.amount,
      frequency: netflix.frequency,
      accountId: netflix.accountId,
      categoryId: 'cat-sub',
    })

    const { default: confirmHandler } = await import('../../../server/api/subscriptions/confirm.post')
    const confirmed = await confirmHandler({} as never)

    expect(confirmed).toMatchObject({
      autoDetected: true,
      accountName: 'Primary Card',
      categoryName: 'Entertainment',
      status: 'active',
    })
    expect(confirmed.lastSeen).toBe('2025-12-10')
    expect(confirmed.nextBilling).toBe('2026-01-10')
  })

  it('detects yearly subscription patterns spanning more than six months', async () => {
    await db.insert(transactions).values([
      {
        id: 'txn-yearly-1',
        accountId: 'acct-sub',
        categoryId: null,
        amount: -9999,
        description: 'DOMAIN RENEWAL INC 1100',
        date: '2025-02-20',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
      {
        id: 'txn-yearly-2',
        accountId: 'acct-sub',
        categoryId: null,
        amount: -9999,
        description: 'DOMAIN RENEWAL INC 2233',
        date: '2026-02-20',
        isRecurring: false,
        isPending: false,
        createdAt: NOW,
      },
    ])

    const { default: detectHandler } = await import('../../../server/api/subscriptions/detect.post')
    const detected = await detectHandler({} as never)
    const yearly = detected.suggestions.find((row: { merchantName: string }) => row.merchantName.includes('DOMAIN RENEWAL'))

    expect(yearly).toMatchObject({
      frequency: 'yearly',
      accountId: 'acct-sub',
      occurrences: 2,
      lastSeen: '2026-02-20',
    })
  })
})
