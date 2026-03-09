import type Database from 'better-sqlite3'
import type { Mock } from 'vitest'
import { eq, and } from 'drizzle-orm'
import { createTestDb } from '../../helpers/test-db'
import { savingsBuckets, users } from '../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
}))

vi.mock('../../../server/utils/db', () => ({
  useDB: mocks.useDB,
}))

const USER_ID = 'user-savings'
const OTHER_USER_ID = 'user-other'
const NOW = '2026-03-09T12:00:00.000Z'

describe('savings endpoints', () => {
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
    globalThis.getRouterParam = vi.fn()

    await db.insert(users).values([
      {
        id: USER_ID,
        name: 'Savings User',
        email: 'savings@example.com',
        passwordHash: 'hash',
        createdAt: NOW,
      },
      {
        id: OTHER_USER_ID,
        name: 'Other User',
        email: 'other@example.com',
        passwordHash: 'hash',
        createdAt: NOW,
      },
    ])
  })

  afterEach(() => {
    sqlite.close()
    vi.useRealTimers()
  })

  it('creates and lists savings buckets with derived fields', async () => {
    ;(globalThis.readBody as Mock).mockResolvedValue({
      name: 'PS6',
      icon: '🎮',
      color: '#f59e0b',
      targetAmount: 700,
      monthlyContribution: 50,
      targetDate: '2026-12-01',
    })

    const { default: createHandler } = await import('../../../server/api/savings/index.post')
    const created = await createHandler({} as never)

    expect(created).toMatchObject({
      name: 'PS6',
      targetAmount: 700,
      currentAmount: 0,
      monthlyContribution: 50,
      priority: 1,
      status: 'active',
      progress: 0,
    })
    expect(created.eta).toMatch(/^2027-/)

    const { default: listHandler } = await import('../../../server/api/savings/index.get')
    const list = await listHandler({} as never)

    expect(list).toHaveLength(1)
    expect(list[0].id).toBe(created.id)
  })

  it('posts deposit and withdrawal transactions with status transitions', async () => {
    await db.insert(savingsBuckets).values({
      id: 'bucket-1',
      userId: USER_ID,
      name: 'Emergency Fund',
      targetAmount: 10000,
      currentAmount: 9000,
      monthlyContribution: 500,
      priority: 1,
      status: 'active',
      createdAt: NOW,
    })

    ;(globalThis.getRouterParam as Mock).mockReturnValue('bucket-1')

    ;(globalThis.readBody as Mock).mockResolvedValue({
      amount: 20,
      note: 'payday',
      date: '2026-03-09',
    })

    const { default: postTransactionHandler } = await import('../../../server/api/savings/[id]/transactions.post')
    const depositResult = await postTransactionHandler({} as never)

    expect(depositResult.transaction.amount).toBe(20)
    expect(depositResult.bucket).toMatchObject({
      currentAmount: 110,
      targetAmount: 100,
      status: 'completed',
      progress: 100,
    })

    ;(globalThis.readBody as Mock).mockResolvedValue({
      amount: -30,
      note: 'needed cash',
      date: '2026-03-10',
    })

    const withdrawalResult = await postTransactionHandler({} as never)

    expect(withdrawalResult.bucket).toMatchObject({
      currentAmount: 80,
      targetAmount: 100,
      status: 'active',
      progress: 80,
    })
  })

  it('returns summary and reorders active bucket priorities', async () => {
    await db.insert(savingsBuckets).values([
      {
        id: 'bucket-a',
        userId: USER_ID,
        name: 'Travel',
        targetAmount: 200000,
        currentAmount: 50000,
        monthlyContribution: 10000,
        priority: 2,
        status: 'active',
        createdAt: NOW,
      },
      {
        id: 'bucket-b',
        userId: USER_ID,
        name: 'Laptop',
        targetAmount: 300000,
        currentAmount: 120000,
        monthlyContribution: 15000,
        priority: 1,
        status: 'active',
        createdAt: NOW,
      },
      {
        id: 'bucket-c',
        userId: USER_ID,
        name: 'Camera',
        targetAmount: 100000,
        currentAmount: 100000,
        monthlyContribution: 0,
        priority: 3,
        status: 'completed',
        createdAt: NOW,
        completedAt: NOW,
      },
    ])

    const { default: summaryHandler } = await import('../../../server/api/savings/summary.get')
    const summary = await summaryHandler({} as never)

    expect(summary).toMatchObject({
      totalSaved: 2700,
      totalTarget: 5000,
      activeBuckets: 2,
      completedBuckets: 1,
      monthlyContributions: 250,
    })
    expect(summary.topBuckets.map((bucket: { id: string }) => bucket.id)).toEqual(['bucket-b', 'bucket-a'])

    ;(globalThis.readBody as Mock).mockResolvedValue({
      order: [
        { id: 'bucket-a', priority: 1 },
        { id: 'bucket-b', priority: 2 },
      ],
    })

    const { default: reorderHandler } = await import('../../../server/api/savings/reorder.put')
    const reorderResult = await reorderHandler({} as never)

    expect(reorderResult).toEqual({ success: true })

    const bucketA = await db
      .select({ priority: savingsBuckets.priority })
      .from(savingsBuckets)
      .where(and(eq(savingsBuckets.id, 'bucket-a'), eq(savingsBuckets.userId, USER_ID)))
      .get()

    const bucketB = await db
      .select({ priority: savingsBuckets.priority })
      .from(savingsBuckets)
      .where(and(eq(savingsBuckets.id, 'bucket-b'), eq(savingsBuckets.userId, USER_ID)))
      .get()

    expect(bucketA?.priority).toBe(1)
    expect(bucketB?.priority).toBe(2)
  })
})
