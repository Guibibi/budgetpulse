import { and, desc, eq, or } from 'drizzle-orm'
import { savingsBuckets, savingsTransactions, users } from '../../../database/schema'
import { useDB } from '../../../utils/db'
import { serializeSavingsTransaction } from '../../../utils/savings'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Bucket id is required' })
  }

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const bucket = await db
    .select({ id: savingsBuckets.id })
    .from(savingsBuckets)
    .where(
      and(
        eq(savingsBuckets.id, id),
        dbUser?.householdId
          ? or(
              eq(savingsBuckets.userId, sessionUser.id),
              eq(savingsBuckets.householdId, dbUser.householdId),
            )
          : eq(savingsBuckets.userId, sessionUser.id),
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
