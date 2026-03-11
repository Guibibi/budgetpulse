import { and, desc, eq } from 'drizzle-orm'
import { savingsBuckets, savingsTransactions } from '../../../database/schema'
import { useDB } from '../../../utils/db'
import { serializeSavingsTransaction } from '../../../utils/savings'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Bucket id is required' })
  }

  const db = useDB()

  const bucket = await db
    .select({ id: savingsBuckets.id })
    .from(savingsBuckets)
    .where(
      and(
        eq(savingsBuckets.id, id),
        eq(savingsBuckets.userId, sessionUser.id),
      ),
    )
    .get()

  if (!bucket) {
    throw createError({ statusCode: 404, statusMessage: 'Savings bucket not found' })
  }

  const rows = await db
    .select()
    .from(savingsTransactions)
    .where(eq(savingsTransactions.bucketId, id))
    .orderBy(desc(savingsTransactions.date), desc(savingsTransactions.createdAt))

  return rows.map(serializeSavingsTransaction)
})
