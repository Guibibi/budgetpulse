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
  let rows: Array<typeof accounts.$inferSelect & { ownerName: string | null }>

  if (dbUser.householdId) {
    rows = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        householdId: accounts.householdId,
        name: accounts.name,
        type: accounts.type,
        balance: accounts.balance,
        peakBalance: accounts.peakBalance,
        creditLimit: accounts.creditLimit,
        interestRate: accounts.interestRate,
        simplefinId: accounts.simplefinId,
        visibility: accounts.visibility,
        createdAt: accounts.createdAt,
        ownerName: users.name,
      })
      .from(accounts)
      .leftJoin(users, eq(users.id, accounts.userId))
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
    rows = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        householdId: accounts.householdId,
        name: accounts.name,
        type: accounts.type,
        balance: accounts.balance,
        peakBalance: accounts.peakBalance,
        creditLimit: accounts.creditLimit,
        interestRate: accounts.interestRate,
        simplefinId: accounts.simplefinId,
        visibility: accounts.visibility,
        createdAt: accounts.createdAt,
        ownerName: users.name,
      })
      .from(accounts)
      .leftJoin(users, eq(users.id, accounts.userId))
      .where(eq(accounts.userId, dbUser.id))
  }

  // Return dollars instead of cents for balance and creditLimit
  return rows.map((a) => ({
    ...a,
    ownerName: a.ownerName,
    isOwn: a.userId === dbUser.id,
    balance: a.balance / 100,
    peakBalance: a.peakBalance != null ? a.peakBalance / 100 : null,
    creditLimit: a.creditLimit != null ? a.creditLimit / 100 : null,
    interestRate: a.interestRate != null ? a.interestRate * 100 : null, // return as %
  }))
})
