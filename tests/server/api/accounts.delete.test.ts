import { and, eq, isNull } from 'drizzle-orm'
import type Database from 'better-sqlite3'
import type { Mock } from 'vitest'
import { createTestDb } from '../../helpers/test-db'
import {
  accounts,
  recurringExpenses,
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

const USER_ID = 'user-account-delete'
const OTHER_USER_ID = 'user-other'
const NOW = '2026-03-09T12:00:00.000Z'

describe('accounts delete endpoint', () => {
  let sqlite: Database
  let db: ReturnType<typeof createTestDb>['db']

  beforeEach(async () => {
    vi.resetModules()

    const testDb = createTestDb()
    sqlite = testDb.sqlite
    db = testDb.db

    mocks.useDB.mockReturnValue(db)

    globalThis.requireUserSession = vi.fn().mockResolvedValue({ user: { id: USER_ID } })
    globalThis.getRouterParam = vi.fn().mockReturnValue('acct-delete')

    await db.insert(users).values([
      {
        id: USER_ID,
        name: 'Delete Owner',
        email: 'owner@example.com',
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
  })

  it('deletes account and cleans up linked records', async () => {
    await db.insert(accounts).values([
      {
        id: 'acct-delete',
        userId: USER_ID,
        name: 'Wrong Connection Card',
        type: 'credit_card',
        balance: -12345,
        simplefinId: 'sf-wrong',
        visibility: 'private',
        createdAt: NOW,
      },
      {
        id: 'acct-keep',
        userId: USER_ID,
        name: 'Keep Checking',
        type: 'checking',
        balance: 10000,
        visibility: 'private',
        createdAt: NOW,
      },
    ])

    await db.insert(transactions).values([
      {
        id: 'tx-delete-1',
        accountId: 'acct-delete',
        amount: -2200,
        description: 'Imported charge',
        date: '2026-03-01',
        createdAt: NOW,
      },
      {
        id: 'tx-keep-1',
        accountId: 'acct-keep',
        amount: -500,
        description: 'Groceries',
        date: '2026-03-01',
        createdAt: NOW,
      },
    ])

    await db.insert(recurringExpenses).values([
      {
        id: 're-delete-1',
        accountId: 'acct-delete',
        amount: 9900,
        description: 'Recurring wrong import',
        frequency: 'monthly',
        nextDue: '2026-04-01',
      },
      {
        id: 're-keep-1',
        accountId: 'acct-keep',
        amount: 2500,
        description: 'Streaming',
        frequency: 'monthly',
        nextDue: '2026-04-01',
      },
    ])

    await db.insert(subscriptions).values([
      {
        id: 'sub-delete-1',
        userId: USER_ID,
        name: 'Service From Deleted Account',
        amount: 1299,
        frequency: 'monthly',
        annualCost: 15588,
        accountId: 'acct-delete',
        status: 'active',
        autoDetected: true,
        createdAt: NOW,
      },
      {
        id: 'sub-keep-1',
        userId: USER_ID,
        name: 'Service From Kept Account',
        amount: 999,
        frequency: 'monthly',
        annualCost: 11988,
        accountId: 'acct-keep',
        status: 'active',
        autoDetected: true,
        createdAt: NOW,
      },
    ])

    const { default: handler } = await import('../../../server/api/accounts/[id].delete')
    const result = await handler({} as never)

    expect(result).toEqual({ ok: true })

    const deletedAccount = await db.select().from(accounts).where(eq(accounts.id, 'acct-delete')).get()
    expect(deletedAccount).toBeUndefined()

    const keptAccount = await db.select().from(accounts).where(eq(accounts.id, 'acct-keep')).get()
    expect(keptAccount).toBeDefined()

    const txForDeleted = await db.select().from(transactions).where(eq(transactions.accountId, 'acct-delete')).all()
    expect(txForDeleted).toHaveLength(0)

    const txForKept = await db.select().from(transactions).where(eq(transactions.accountId, 'acct-keep')).all()
    expect(txForKept).toHaveLength(1)

    const recurringForDeleted = await db
      .select()
      .from(recurringExpenses)
      .where(eq(recurringExpenses.accountId, 'acct-delete'))
      .all()
    expect(recurringForDeleted).toHaveLength(0)

    const recurringForKept = await db
      .select()
      .from(recurringExpenses)
      .where(eq(recurringExpenses.accountId, 'acct-keep'))
      .all()
    expect(recurringForKept).toHaveLength(1)

    const clearedSubscriptions = await db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.id, 'sub-delete-1'), isNull(subscriptions.accountId)))
      .all()
    expect(clearedSubscriptions).toHaveLength(1)

    const keptSubscription = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.id, 'sub-keep-1'))
      .get()
    expect(keptSubscription?.accountId).toBe('acct-keep')
  })

  it('rejects deleting an account owned by another user', async () => {
    await db.insert(accounts).values({
      id: 'acct-delete',
      userId: OTHER_USER_ID,
      name: 'Other User Account',
      type: 'checking',
      balance: 0,
      visibility: 'private',
      createdAt: NOW,
    })

    const { default: handler } = await import('../../../server/api/accounts/[id].delete')

    await expect(handler({} as never)).rejects.toMatchObject({
      statusCode: 403,
      statusMessage: 'Forbidden',
    })
  })

  it('returns 404 when account does not exist', async () => {
    ;(globalThis.getRouterParam as Mock).mockReturnValue('missing-account')

    const { default: handler } = await import('../../../server/api/accounts/[id].delete')

    await expect(handler({} as never)).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: 'Account not found',
    })
  })
})
