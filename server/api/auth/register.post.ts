import bcrypt from 'bcryptjs'
import { nanoid } from 'nanoid'
import { eq } from 'drizzle-orm'
import { households, users } from '../../database/schema'
import { useDB } from '../../utils/db'
import { seedDefaultCategories } from '../../utils/seed-categories'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const { name, email, password } = body ?? {}

  if (!name || !email || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Name, email and password are required' })
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(email)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid email format' })
  }

  if (password.length < 8) {
    throw createError({ statusCode: 400, statusMessage: 'Password must be at least 8 characters' })
  }

  const db = useDB()

  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).get()
  if (existing) {
    throw createError({ statusCode: 409, statusMessage: 'Email already in use' })
  }

  const passwordHash = await bcrypt.hash(password, 12)
  const id = nanoid()
  const householdId = nanoid()
  const now = new Date().toISOString()
  const trimmedName = name.trim()
  const householdName = `${trimmedName}'s Budget`

  await db.insert(households).values({
    id: householdId,
    name: householdName,
    createdAt: now,
  })

  await db.insert(users).values({
    id,
    name: trimmedName,
    email,
    passwordHash,
    householdId,
    role: 'owner',
    createdAt: now,
  })

  await seedDefaultCategories(id, db)

  await setUserSession(event, {
    user: {
      id,
      name: trimmedName,
      email,
      householdId,
      householdName,
      role: 'owner',
    },
  })

  return {
    user: {
      id,
      name: trimmedName,
      email,
      householdId,
      householdName,
      role: 'owner',
    },
  }
})
