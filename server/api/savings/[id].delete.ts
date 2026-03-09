import { and, eq } from 'drizzle-orm'
import { allocationRules, savingsBuckets, savingsTransactions } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Bucket id is required' })
  }

  const db = useDB()

  const existing = await db
    .select()
    .from(savingsBuckets)
    .where(and(eq(savingsBuckets.id, id), eq(savingsBuckets.userId, sessionUser.id)))
    .get()

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Savings bucket not found' })
  }

  db.transaction((tx) => {
    tx
      .delete(savingsTransactions)
      .where(eq(savingsTransactions.bucketId, id))
      .run()

    tx
      .delete(allocationRules)
      .where(eq(allocationRules.bucketId, id))
      .run()

    tx
      .delete(savingsBuckets)
      .where(eq(savingsBuckets.id, id))
      .run()
  })

  return { success: true }
})
