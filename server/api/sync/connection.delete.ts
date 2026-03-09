import { eq, and, isNotNull } from 'drizzle-orm'
import { simplefinConnections, accounts } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const db = useDB()

  await db
    .delete(simplefinConnections)
    .where(eq(simplefinConnections.userId, sessionUser.id))

  await db
    .update(accounts)
    .set({ simplefinId: null })
    .where(
      and(
        eq(accounts.userId, sessionUser.id),
        isNotNull(accounts.simplefinId),
      ),
    )

  return { success: true }
})
