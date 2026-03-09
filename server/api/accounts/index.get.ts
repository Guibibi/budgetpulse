import { eq, or, and, ne } from 'drizzle-orm'
import { accounts, users } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const db = useDB()

  // Fetch full user to get householdId
  const dbUser = await db.select().from(users).where(eq(users.id, sessionUser.id)).get()
  if (!dbUser) {
    throw createError({ statusCode: 401, statusMessage: 'User not found' })
  }

  // Fetch user's own accounts + shared household accounts
  let rows: typeof accounts.$inferSelect[]

  if (dbUser.householdId) {
    rows = await db
      .select()
      .from(accounts)
      .where(
        or(
          eq(accounts.userId, dbUser.id),
          and(
            eq(accounts.householdId, dbUser.householdId),
            ne(accounts.visibility, 'private'),
          ),
        ),
      )
  } else {
    rows = await db.select().from(accounts).where(eq(accounts.userId, dbUser.id))
  }

  // Return dollars instead of cents for balance and creditLimit
  return rows.map((a) => ({
    ...a,
    balance: a.balance / 100,
    peakBalance: a.peakBalance != null ? a.peakBalance / 100 : null,
    creditLimit: a.creditLimit != null ? a.creditLimit / 100 : null,
    interestRate: a.interestRate != null ? a.interestRate * 100 : null, // return as %
  }))
})
