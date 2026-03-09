import { and, eq, inArray, or } from 'drizzle-orm'
import { savingsBuckets, users } from '../../database/schema'
import { useDB } from '../../utils/db'

interface ReorderItem {
  id: string
  priority: number
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)
  const order = body?.order

  if (!Array.isArray(order)) {
    throw createError({ statusCode: 400, statusMessage: 'order must be an array' })
  }

  const parsedOrder: ReorderItem[] = order.map((item) => {
    if (
      !item
      || typeof item.id !== 'string'
      || !item.id
      || typeof item.priority !== 'number'
      || !Number.isFinite(item.priority)
      || item.priority < 1
    ) {
      throw createError({ statusCode: 400, statusMessage: 'Each order entry must include id and positive priority' })
    }

    return {
      id: item.id,
      priority: Math.trunc(item.priority),
    }
  })

  if (parsedOrder.length === 0) {
    return { success: true }
  }

  const ids = parsedOrder.map(item => item.id)
  const uniqueIds = new Set(ids)
  if (uniqueIds.size !== ids.length) {
    throw createError({ statusCode: 400, statusMessage: 'order contains duplicate bucket IDs' })
  }

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const accessibleBuckets = await db
    .select({ id: savingsBuckets.id })
    .from(savingsBuckets)
    .where(
      and(
        inArray(savingsBuckets.id, ids),
        dbUser?.householdId
          ? or(
              eq(savingsBuckets.userId, sessionUser.id),
              eq(savingsBuckets.householdId, dbUser.householdId),
            )
          : eq(savingsBuckets.userId, sessionUser.id),
      ),
    )

  if (accessibleBuckets.length !== ids.length) {
    throw createError({ statusCode: 403, statusMessage: 'One or more buckets are not accessible' })
  }

  db.transaction((tx) => {
    for (const item of parsedOrder) {
      tx
        .update(savingsBuckets)
        .set({ priority: item.priority })
        .where(eq(savingsBuckets.id, item.id))
        .run()
    }
  })

  return { success: true }
})
