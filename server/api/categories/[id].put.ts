import { eq } from 'drizzle-orm'
import { categories, users } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const id = getRouterParam(event, 'id')!
  const body = await readBody(event)
  const { name, icon, color, budgetAmount, isEssential } = body ?? {}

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
    .select({ householdId: users.householdId })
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

  const [updated] = await db
    .update(categories)
    .set(updates)
    .where(eq(categories.id, id))
    .returning()

  return { category: updated }
})
