import { nanoid } from 'nanoid'
import { categories } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event)
  const body = await readBody(event)
  const { name, icon, color, budgetAmount, isEssential } = body ?? {}

  if (!name) {
    throw createError({ statusCode: 400, statusMessage: 'Category name is required' })
  }

  const db = useDB()

  const id = nanoid()
  const [category] = await db
    .insert(categories)
    .values({
      id,
      userId: session.user.id,
      name,
      icon: icon ?? null,
      color: color ?? null,
      budgetAmount: budgetAmount ?? 0,
      isEssential: isEssential ?? false,
    })
    .returning()

  return { category }
})
