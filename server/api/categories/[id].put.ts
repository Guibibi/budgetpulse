import { eq } from 'drizzle-orm'
import { categories, users } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const id = getRouterParam(event, 'id')!
  const body = await readBody(event)
  const { name, icon, color, budgetAmount, isEssential, isHousehold } = body ?? {}

  const db = useDB()

  const existing = await db
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .get()

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Category not found' })
  }

  const dbUser = await db
    .select({ householdId: users.householdId, role: users.role })
    .from(users)
    .where(eq(users.id, session.user.id))
    .get()

  const isOwner = existing.userId === session.user.id
  const isHouseholdShared = !!(existing.householdId && dbUser?.householdId && existing.householdId === dbUser.householdId)

  if (!isOwner && !isHouseholdShared) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const updates: Partial<typeof existing> = {}
  if (name !== undefined) updates.name = name
  if (icon !== undefined) updates.icon = icon
  if (color !== undefined) updates.color = color
  if (budgetAmount !== undefined) updates.budgetAmount = budgetAmount
  if (isEssential !== undefined) updates.isEssential = isEssential

  if (isHousehold !== undefined) {
    if (typeof isHousehold !== 'boolean') {
      throw createError({ statusCode: 400, statusMessage: 'isHousehold must be a boolean' })
    }

    if (!dbUser?.householdId) {
      throw createError({ statusCode: 400, statusMessage: 'Join a household before changing category scope' })
    }

    if (dbUser.role !== 'owner') {
      throw createError({ statusCode: 403, statusMessage: 'Only household owners can change category scope' })
    }

    if (isHousehold) {
      updates.householdId = dbUser.householdId
      updates.userId = null
    } else {
      updates.householdId = null
      updates.userId = session.user.id
    }
  }

  const [updated] = await db
    .update(categories)
    .set(updates)
    .where(eq(categories.id, id))
    .returning()

  return {
    category: {
      ...updated,
      isHousehold: updated.householdId != null,
    },
  }
})
