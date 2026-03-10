import type Database from 'better-sqlite3'
import type { Mock } from 'vitest'
import { eq } from 'drizzle-orm'
import { createTestDb } from '../../helpers/test-db'
import { accounts, categories, users } from '../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
}))

vi.mock('../../../server/utils/db', () => ({
  useDB: mocks.useDB,
}))

const USER_ID = 'user-categories'
const NOW = '2026-03-10T12:00:00.000Z'

describe('category hierarchy endpoints', () => {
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

    await db.insert(users).values({
      id: USER_ID,
      name: 'Category User',
      email: 'cat@example.com',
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
        id: 'cat-food',
        userId: USER_ID,
        householdId: null,
        parentId: null,
        name: 'Food',
      },
      {
        id: 'cat-restaurants',
        userId: USER_ID,
        householdId: null,
        parentId: 'cat-food',
        name: 'Restaurants',
      },
    ])
  })

  afterEach(() => {
    sqlite.close()
    vi.useRealTimers()
  })

  it('creates sub-categories under top-level parents', async () => {
    ;(globalThis.readBody as Mock).mockResolvedValue({
      name: 'Coffee',
      parentId: 'cat-food',
      budgetAmount: 1200,
      isEssential: false,
      isHousehold: false,
    })

    const { default: handler } = await import('../../../server/api/categories/index.post')
    const result = await handler({} as never)

    expect(result.category.name).toBe('Coffee')
    expect(result.category.parentId).toBe('cat-food')
    expect(result.category.isAssignable).toBe(true)
  })

  it('rejects nesting deeper than one child level', async () => {
    ;(globalThis.readBody as Mock).mockResolvedValue({
      name: 'Very Specific',
      parentId: 'cat-restaurants',
      isHousehold: false,
    })

    const { default: handler } = await import('../../../server/api/categories/index.post')
    await expect(handler({} as never)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Only top-level categories can be parents',
    })
  })

  it('rejects assigning parent categories to transactions', async () => {
    ;(globalThis.readBody as Mock).mockResolvedValue({
      accountId: 'acct-1',
      amount: -20,
      description: 'Lunch',
      date: '2026-03-10',
      categoryId: 'cat-food',
    })

    const { default: handler } = await import('../../../server/api/transactions/index.post')
    await expect(handler({} as never)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Category groups cannot be assigned. Choose a sub-category.',
    })
  })

  it('prevents deleting a category group while it has children', async () => {
    ;(globalThis.getRouterParam as Mock).mockReturnValue('cat-food')

    const { default: handler } = await import('../../../server/api/categories/[id].delete')
    await expect(handler({} as never)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Delete or move sub-categories before deleting this group',
    })
  })

  it('prevents converting groups with children into sub-categories', async () => {
    ;(globalThis.getRouterParam as Mock).mockReturnValue('cat-food')
    ;(globalThis.readBody as Mock).mockResolvedValue({
      parentId: 'cat-restaurants',
    })

    const { default: handler } = await import('../../../server/api/categories/[id].put')
    await expect(handler({} as never)).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'Category groups cannot become sub-categories',
    })
  })

  it('allows updates when isHousehold is provided but unchanged', async () => {
    ;(globalThis.getRouterParam as Mock).mockReturnValue('cat-food')
    ;(globalThis.readBody as Mock).mockResolvedValue({
      name: 'Food and Dining',
      isHousehold: false,
    })

    const { default: handler } = await import('../../../server/api/categories/[id].put')
    const result = await handler({} as never)

    expect(result.category.name).toBe('Food and Dining')
    expect(result.category.isHousehold).toBe(false)
  })

  it('keeps parentId when isHousehold is provided but unchanged', async () => {
    ;(globalThis.getRouterParam as Mock).mockReturnValue('cat-restaurants')
    ;(globalThis.readBody as Mock).mockResolvedValue({
      name: 'Dining Out',
      isHousehold: false,
    })

    const { default: handler } = await import('../../../server/api/categories/[id].put')
    await handler({} as never)

    const updated = await db
      .select()
      .from(categories)
      .where(eq(categories.id, 'cat-restaurants'))
      .get()

    expect(updated?.name).toBe('Dining Out')
    expect(updated?.parentId).toBe('cat-food')
  })

  it('returns category assignable metadata', async () => {
    const { default: handler } = await import('../../../server/api/categories/index.get')
    const result = await handler({} as never)

    const food = result.find((category: { id: string }) => category.id === 'cat-food')
    const restaurants = result.find((category: { id: string }) => category.id === 'cat-restaurants')

    expect(food).toMatchObject({ hasChildren: true, isAssignable: false })
    expect(restaurants).toMatchObject({ hasChildren: false, isAssignable: true })
  })

  it('stores parent id updates when moving a leaf to top-level', async () => {
    ;(globalThis.getRouterParam as Mock).mockReturnValue('cat-restaurants')
    ;(globalThis.readBody as Mock).mockResolvedValue({
      parentId: null,
    })

    const { default: handler } = await import('../../../server/api/categories/[id].put')
    await handler({} as never)

    const updated = await db
      .select()
      .from(categories)
      .where(eq(categories.id, 'cat-restaurants'))
      .get()

    expect(updated?.parentId).toBeNull()
  })
})
