import { and, eq, or } from 'drizzle-orm'
import { subscriptions, users } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const id = getRouterParam(event, 'id')

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Subscription id is required' })
  }

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const existing = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.id, id),
        dbUser?.householdId
          ? or(
              eq(subscriptions.userId, sessionUser.id),
              eq(subscriptions.householdId, dbUser.householdId),
            )
          : eq(subscriptions.userId, sessionUser.id),
      ),
    )
    .get()

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Subscription not found' })
  }

  await db
    .delete(subscriptions)
    .where(eq(subscriptions.id, id))

  return { success: true }
})
