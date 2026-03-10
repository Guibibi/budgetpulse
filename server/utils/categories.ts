import { and, eq, or } from 'drizzle-orm'
import { categories, users, type Category } from '../database/schema'
import type { useDB } from './db'

type DB = ReturnType<typeof useDB>

interface UserCategoryContext {
  householdId: string | null
  role: 'owner' | 'partner'
}

export function buildCategoryAccessWhere(userId: string, householdId: string | null) {
  if (householdId) {
    return or(
      eq(categories.userId, userId),
      eq(categories.householdId, householdId),
    )
  }

  return eq(categories.userId, userId)
}

export async function getUserCategoryContext(
  db: DB,
  userId: string,
): Promise<UserCategoryContext | null> {
  const row = await db
    .select({ householdId: users.householdId, role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .get()

  return row ?? null
}

export async function listAccessibleCategories(
  db: DB,
  userId: string,
): Promise<Category[]> {
  const user = await getUserCategoryContext(db, userId)
  if (!user) return []

  return db
    .select()
    .from(categories)
    .where(buildCategoryAccessWhere(userId, user.householdId))
}

export async function getAccessibleCategory(
  db: DB,
  userId: string,
  categoryId: string,
): Promise<Category | null> {
  const user = await getUserCategoryContext(db, userId)
  if (!user) return null

  const category = await db
    .select()
    .from(categories)
    .where(
      and(
        eq(categories.id, categoryId),
        buildCategoryAccessWhere(userId, user.householdId),
      ),
    )
    .get()

  return category ?? null
}

export async function hasChildCategories(db: DB, categoryId: string): Promise<boolean> {
  const child = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.parentId, categoryId))
    .get()

  return !!child
}

export async function requireAccessibleCategory(
  db: DB,
  userId: string,
  categoryId: string,
): Promise<Category> {
  const category = await getAccessibleCategory(db, userId, categoryId)

  if (!category) {
    throw createError({ statusCode: 404, statusMessage: 'Category not found' })
  }

  return category
}

export async function requireAssignableCategory(
  db: DB,
  userId: string,
  categoryId: string,
): Promise<Category> {
  const category = await requireAccessibleCategory(db, userId, categoryId)

  if (await hasChildCategories(db, category.id)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Category groups cannot be assigned. Choose a sub-category.',
    })
  }

  return category
}

function categoryMatchesScope(
  category: Pick<Category, 'userId' | 'householdId'>,
  userId: string,
  targetHouseholdId: string | null,
) {
  if (targetHouseholdId) {
    return category.householdId === targetHouseholdId
  }

  return category.userId === userId && category.householdId == null
}

interface ValidateCategoryParentInput {
  db: DB
  userId: string
  categoryId?: string
  parentId: string | null
  targetHouseholdId: string | null
}

export async function validateCategoryParent({
  db,
  userId,
  categoryId,
  parentId,
  targetHouseholdId,
}: ValidateCategoryParentInput): Promise<string | null> {
  if (!parentId) {
    return null
  }

  if (categoryId && parentId === categoryId) {
    throw createError({ statusCode: 400, statusMessage: 'Category cannot be its own parent' })
  }

  const parent = await requireAccessibleCategory(db, userId, parentId)

  if (!categoryMatchesScope(parent, userId, targetHouseholdId)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Parent category must be in the same scope',
    })
  }

  if (parent.parentId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Only top-level categories can be parents',
    })
  }

  return parent.id
}
