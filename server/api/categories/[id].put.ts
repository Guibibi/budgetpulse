import { eq } from 'drizzle-orm'
import { categories } from '../../database/schema'
import {
  getUserCategoryContext,
  hasChildCategories,
  validateCategoryParent,
} from '../../utils/categories'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const id = getRouterParam(event, 'id')!
  const body = await readBody(event)
  const { name, icon, color, budgetAmount, isEssential, isHousehold, parentId } = body ?? {}

  const db = useDB()

  const existing = await db
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .get()

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Category not found' })
  }

  const dbUser = await getUserCategoryContext(db, session.user.id)
  if (!dbUser) {
    throw createError({ statusCode: 404, statusMessage: 'User not found' })
  }

  const isOwner = existing.userId === session.user.id
  const isHouseholdShared = !!(existing.householdId && dbUser?.householdId && existing.householdId === dbUser.householdId)

  if (!isOwner && !isHouseholdShared) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const updates: Partial<typeof existing> = {}
  if (name !== undefined) {
    if (typeof name !== 'string' || !name.trim()) {
      throw createError({ statusCode: 400, statusMessage: 'name must be a non-empty string' })
    }
    updates.name = name.trim()
  }
  if (icon !== undefined) updates.icon = icon
  if (color !== undefined) updates.color = color
  if (budgetAmount !== undefined) {
    if (typeof budgetAmount !== 'number') {
      throw createError({ statusCode: 400, statusMessage: 'budgetAmount must be a number' })
    }
    updates.budgetAmount = budgetAmount
  }
  if (isEssential !== undefined) updates.isEssential = isEssential

  let nextHouseholdId = existing.householdId
  let nextUserId = existing.userId
  const childExists = await hasChildCategories(db, existing.id)
  const currentIsHousehold = existing.householdId != null
  let scopeWillChange = false

  if (isHousehold !== undefined) {
    if (typeof isHousehold !== 'boolean') {
      throw createError({ statusCode: 400, statusMessage: 'isHousehold must be a boolean' })
    }

    scopeWillChange = isHousehold !== currentIsHousehold

    if (scopeWillChange) {
      if (!dbUser?.householdId) {
        throw createError({ statusCode: 400, statusMessage: 'Join a household before changing category scope' })
      }

      if (dbUser.role !== 'owner') {
        throw createError({ statusCode: 403, statusMessage: 'Only household owners can change category scope' })
      }

      if (childExists) {
        throw createError({
          statusCode: 400,
          statusMessage: 'Move or delete sub-categories before changing this category scope',
        })
      }

      if (isHousehold) {
        nextHouseholdId = dbUser.householdId
        nextUserId = null
      } else {
        nextHouseholdId = null
        nextUserId = session.user.id
      }

      updates.householdId = nextHouseholdId
      updates.userId = nextUserId
    }
  }

  let nextParentId = existing.parentId
  const parentProvided = parentId !== undefined
  if (parentProvided) {
    if (parentId === null || parentId === '') {
      nextParentId = null
    } else if (typeof parentId !== 'string' || !parentId.trim()) {
      throw createError({ statusCode: 400, statusMessage: 'parentId must be a valid id or null' })
    } else {
      nextParentId = parentId.trim()
    }
  } else if (scopeWillChange && existing.parentId) {
    // Prevent cross-scope parent links when only scope changes.
    nextParentId = null
  }

  if (childExists && nextParentId !== null) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Category groups cannot become sub-categories',
    })
  }

  if (nextParentId !== null) {
    nextParentId = await validateCategoryParent({
      db,
      userId: session.user.id,
      categoryId: id,
      parentId: nextParentId,
      targetHouseholdId: nextHouseholdId,
    })
  }

  if (parentProvided || (scopeWillChange && existing.parentId)) {
    updates.parentId = nextParentId
  }

  const updated = await db
    .update(categories)
    .set(updates)
    .where(eq(categories.id, id))
    .returning()
    .get()
  if (!updated) {
    throw createError({ statusCode: 404, statusMessage: 'Category not found' })
  }

  const hasChildren = await hasChildCategories(db, updated.id)

  return {
    category: {
      ...updated,
      isHousehold: updated.householdId != null,
      hasChildren,
      isAssignable: !hasChildren,
    },
  }
})
