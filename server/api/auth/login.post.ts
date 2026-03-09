import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { households, users } from '../../database/schema'
import { useDB } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const { email, password } = body ?? {}

  if (!email || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Email and password are required' })
  }

  const db = useDB()

  const row = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      passwordHash: users.passwordHash,
      householdId: users.householdId,
      role: users.role,
      householdName: households.name,
    })
    .from(users)
    .leftJoin(households, eq(households.id, users.householdId))
    .where(eq(users.email, email))
    .get()

  if (!row) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid email or password' })
  }

  const valid = await bcrypt.compare(password, row.passwordHash)
  if (!valid) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid email or password' })
  }

  const user = {
    id: row.id,
    name: row.name,
    email: row.email,
    householdId: row.householdId ?? null,
    householdName: row.householdName ?? null,
    role: row.role,
  }

  await setUserSession(event, { user })

  return { user }
})
