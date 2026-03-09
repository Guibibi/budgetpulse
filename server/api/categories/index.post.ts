import { nanoid } from 'nanoid'
import { eq } from 'drizzle-orm'
import { categories, users } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const body = await readBody(event)
  const { name, icon, color, budgetAmount, isEssential, isHousehold } = body ?? {}

  if (!name) {
    throw createError({ statusCode: 400, statusMessage: 'Category name is required' })
  }

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId, role: users.role })
    .from(users)
    .where(eq(users.id, session.user.id))
    .get()

  if (isHousehold === true) {
    if (!dbUser?.householdId) {
      throw createError({ statusCode: 400, statusMessage: 'Join a household before creating shared categories' })
    }
    if (dbUser.role !== 'owner') {
      throw createError({ statusCode: 403, statusMessage: 'Only household owners can create shared categories' })
    }
  }

  const id = nanoid()
  const [category] = await db
    .insert(categories)
    .values({
      id,
      userId: isHousehold === true ? null : session.user.id,
      householdId: isHousehold === true ? (dbUser?.householdId ?? null) : null,
      name,
      icon: icon ?? null,
      color: color ?? null,
      budgetAmount: budgetAmount ?? 0,
      isEssential: isEssential ?? false,
    })
    .returning()

  return {
    category: {
      ...category,
      isHousehold: category.householdId != null,
    },
  }
})
