import { and, eq, inArray } from 'drizzle-orm'
import { savingsBuckets } from '../../database/schema'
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

  const ownedBuckets = await db
    .select({ id: savingsBuckets.id })
    .from(savingsBuckets)
    .where(and(eq(savingsBuckets.userId, sessionUser.id), inArray(savingsBuckets.id, ids)))

  if (ownedBuckets.length !== ids.length) {
    throw createError({ statusCode: 403, statusMessage: 'One or more buckets do not belong to this user' })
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
