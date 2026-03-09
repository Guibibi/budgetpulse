import type Database from 'better-sqlite3'
import type { Mock } from 'vitest'
import { createTestDb } from '../../../helpers/test-db'
import {
  accounts,
  categories,
  categorizationRules,
  transactions,
  users,
} from '../../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
}))

vi.mock('../../../../server/utils/db', () => ({
  useDB: mocks.useDB,
}))

const USER_ID = 'user-rules'
const NOW = '2026-03-09T12:00:00.000Z'

describe('POST /api/categories/rules/suggest', () => {
  let sqlite: Database
  let db: ReturnType<typeof createTestDb>['db']

  beforeEach(async () => {
    vi.resetModules()
    const testDb = createTestDb()
    sqlite = testDb.sqlite
    db = testDb.db

    mocks.useDB.mockReturnValue(db)

    globalThis.requireUserSession = vi.fn().mockResolvedValue({ user: { id: USER_ID } })
    globalThis.readBody = vi.fn()

    await db.insert(users).values({
      id: USER_ID,
      name: 'Rules User',
      email: 'rules@example.com',
      passwordHash: 'hash',
      createdAt: NOW,
    })

    await db.insert(accounts).values({
      id: 'acct-rules',
      userId: USER_ID,
      name: 'Checking',
      type: 'checking',
      balance: 0,
      visibility: 'private',
      createdAt: NOW,
    })
  })

  afterEach(() => {
    sqlite.close()
  })

  it('returns exists=true when a matching rule already exists (case-insensitive)', async () => {
    await db.insert(categories).values({
      id: 'cat-food',
      userId: USER_ID,
      name: 'Food',
    })

    await db.insert(transactions).values({
      id: 'txn-1',
      accountId: 'acct-rules',
      categoryId: null,
      amount: -2300,
      description: 'Uber Eats Toronto',
      date: '2026-03-05',
      isRecurring: false,
      isPending: false,
      createdAt: NOW,
    })

    await db.insert(categorizationRules).values({
      id: 'rule-1',
      userId: USER_ID,
      pattern: 'UBER EATS',
      categoryId: 'cat-food',
      createdAt: NOW,
    })

    ;(globalThis.readBody as Mock).mockResolvedValue({
      transactionId: 'txn-1',
      categoryId: 'cat-food',
    })

    const { default: handler } = await import('../../../../server/api/categories/rules/suggest.post')
    const result = await handler({} as never)

    expect(result.exists).toBe(true)
    expect(result.rule).toMatchObject({
      id: 'rule-1',
      pattern: 'UBER EATS',
      categoryId: 'cat-food',
    })
    expect(result.suggestion).toBeUndefined()
  })

  it('returns a pattern suggestion when no matching rule exists', async () => {
    await db.insert(categories).values({
      id: 'cat-ent',
      userId: USER_ID,
      name: 'Entertainment',
    })

    await db.insert(transactions).values({
      id: 'txn-2',
      accountId: 'acct-rules',
      categoryId: null,
      amount: -1099,
      description: 'SPOTIFY*1A2B3C',
      date: '2026-03-06',
      isRecurring: false,
      isPending: false,
      createdAt: NOW,
    })

    ;(globalThis.readBody as Mock).mockResolvedValue({
      transactionId: 'txn-2',
      categoryId: 'cat-ent',
    })

    const { default: handler } = await import('../../../../server/api/categories/rules/suggest.post')
    const result = await handler({} as never)

    expect(result).toEqual({
      exists: false,
      suggestion: {
        pattern: 'SPOTIFY',
        categoryId: 'cat-ent',
        categoryName: 'Entertainment',
      },
    })
  })
})
