import { nanoid } from 'nanoid'
import { eq } from 'drizzle-orm'
import { accounts, users } from '../../database/schema'
import { useDB } from '../../utils/db'

const VALID_TYPES = ['checking', 'savings', 'credit_card'] as const

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)

  const body = await readBody(event)
  const { name, type, balance, creditLimit, interestRate, visibility } = body ?? {}

  if (!name || typeof name !== 'string' || name.trim() === '') {
    throw createError({ statusCode: 400, statusMessage: 'name is required' })
  }

  if (!VALID_TYPES.includes(type)) {
    throw createError({
      statusCode: 400,
      statusMessage: `type must be one of: ${VALID_TYPES.join(', ')}`,
    })
  }

  const balanceCents = typeof balance === 'number' ? Math.round(balance * 100) : 0
  const peakBalanceCents = type === 'credit_card' && balanceCents < 0
    ? Math.abs(balanceCents)
    : 0
  const creditLimitCents =
    creditLimit != null && typeof creditLimit === 'number'
      ? Math.round(creditLimit * 100)
      : null
  const interestRateDecimal =
    interestRate != null && typeof interestRate === 'number'
      ? interestRate / 100
      : null

  const db = useDB()
  const dbUser = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  const requestedVisibility = visibility ?? 'private'
  if ((requestedVisibility === 'shared' || requestedVisibility === 'balance_only') && !dbUser?.householdId) {
    throw createError({ statusCode: 400, statusMessage: 'Join a household before sharing an account' })
  }

  const created = await db
    .insert(accounts)
    .values({
      id: nanoid(),
      userId: sessionUser.id,
      name: name.trim(),
      type,
      balance: balanceCents,
      peakBalance: type === 'credit_card' ? peakBalanceCents : undefined,
      creditLimit: creditLimitCents ?? undefined,
      interestRate: interestRateDecimal ?? undefined,
      visibility: requestedVisibility,
      householdId: requestedVisibility === 'private' ? null : (dbUser?.householdId ?? null),
      createdAt: new Date().toISOString(),
    })
    .returning()
    .get()
  if (!created) {
    throw createError({ statusCode: 500, statusMessage: 'Failed to create account' })
  }

  return {
    ...created,
    balance: created.balance / 100,
    peakBalance: created.peakBalance != null ? created.peakBalance / 100 : null,
    creditLimit: created.creditLimit != null ? created.creditLimit / 100 : null,
    interestRate: created.interestRate != null ? created.interestRate * 100 : null,
  }
})
