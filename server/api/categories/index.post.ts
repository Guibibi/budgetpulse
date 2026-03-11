import { nanoid } from 'nanoid'
import { categories } from '../../database/schema'
import {
  getUserCategoryContext,
  hasChildCategories,
  validateCategoryParent,
} from '../../utils/categories'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const body = await readBody(event)
  const { name, icon, color, budgetAmount, isEssential, isHousehold, parentId } = body ?? {}

  if (!name || typeof name !== 'string' || !name.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'Category name is required' })
  }

  const db = useDB()
  const dbUser = await getUserCategoryContext(db, session.user.id)
  if (!dbUser) {
    throw createError({ statusCode: 404, statusMessage: 'User not found' })
  }

  if (isHousehold === true) {
    if (!dbUser?.householdId) {
      throw createError({ statusCode: 400, statusMessage: 'Join a household before creating shared categories' })
    }
    if (dbUser.role !== 'owner') {
      throw createError({ statusCode: 403, statusMessage: 'Only household owners can create shared categories' })
    }
  }

  if (budgetAmount !== undefined && typeof budgetAmount !== 'number') {
    throw createError({ statusCode: 400, statusMessage: 'budgetAmount must be a number' })
  }

  const targetHouseholdId = isHousehold === true ? (dbUser?.householdId ?? null) : null
  let normalizedParentId: string | null = null
  if (parentId !== undefined && parentId !== null && parentId !== '') {
    if (typeof parentId !== 'string' || !parentId.trim()) {
      throw createError({ statusCode: 400, statusMessage: 'parentId must be a valid id or null' })
    }

    normalizedParentId = await validateCategoryParent({
      db,
      userId: session.user.id,
      parentId: parentId.trim(),
      targetHouseholdId,
    })
  }

  const id = nanoid()
  const category = await db
    .insert(categories)
    .values({
      id,
      userId: isHousehold === true ? null : session.user.id,
      householdId: targetHouseholdId,
      parentId: normalizedParentId,
      name: name.trim(),
      icon: icon ?? null,
      color: color ?? null,
      budgetAmount: budgetAmount ?? 0,
      isEssential: isEssential ?? false,
    })
    .returning()
    .get()
  if (!category) {
    throw createError({ statusCode: 500, statusMessage: 'Failed to create category' })
  }

  const hasChildren = await hasChildCategories(db, category.id)

  return {
    category: {
      ...category,
      isHousehold: category.householdId != null,
      hasChildren,
      isAssignable: !hasChildren,
    },
  }
})
