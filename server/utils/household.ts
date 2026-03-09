import { and, eq, ne, or } from 'drizzle-orm'
import { accounts, households, users, type Account, type Household } from '../database/schema'
import type { useDB } from './db'

type DB = ReturnType<typeof useDB>

interface HouseholdMember {
  id: string
  name: string
  email: string
  role: string
  createdAt: string
}

export interface HouseholdMemberResponse {
  id: string
  name: string
  email: string
  role: 'owner' | 'partner'
  createdAt: string
}

export interface HouseholdResponse {
  id: string
  name: string
  members: HouseholdMemberResponse[]
  createdAt: string
}

export async function getHouseholdWithMembers(db: DB, householdId: string): Promise<{
  household: Household
  members: HouseholdMember[]
}> {
  const household = await db
    .select()
    .from(households)
    .where(eq(households.id, householdId))
    .get()

  if (!household) {
    throw createError({ statusCode: 404, statusMessage: 'Household not found' })
  }

  const members = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.householdId, householdId))

  return { household, members }
}

export async function getAccessibleAccountIds(
  db: DB,
  userId: string,
  householdId: string | null,
): Promise<string[]> {
  const rows = householdId
    ? await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(
          or(
            eq(accounts.userId, userId),
            and(
              eq(accounts.householdId, householdId),
              ne(accounts.visibility, 'private'),
            ),
          ),
        )
    : await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.userId, userId))

  return [...new Set(rows.map(row => row.id))]
}

export async function getAccessibleCheckingAccounts(
  db: DB,
  userId: string,
  householdId: string | null,
): Promise<Account[]> {
  return householdId
    ? db
        .select()
        .from(accounts)
        .where(
          and(
            eq(accounts.type, 'checking'),
            or(
              eq(accounts.userId, userId),
              and(
                eq(accounts.householdId, householdId),
                ne(accounts.visibility, 'private'),
              ),
            ),
          ),
        )
    : db
        .select()
        .from(accounts)
        .where(and(eq(accounts.userId, userId), eq(accounts.type, 'checking')))
}

export async function canAccessAccount(
  db: DB,
  userId: string,
  accountId: string,
): Promise<{ canView: boolean, canViewTransactions: boolean, isOwner: boolean }> {
  const user = await db
    .select({ householdId: users.householdId })
    .from(users)
    .where(eq(users.id, userId))
    .get()

  const account = await db
    .select({
      userId: accounts.userId,
      householdId: accounts.householdId,
      visibility: accounts.visibility,
    })
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .get()

  if (!user || !account) {
    return { canView: false, canViewTransactions: false, isOwner: false }
  }

  if (account.userId === userId) {
    return { canView: true, canViewTransactions: true, isOwner: true }
  }

  if (!user.householdId || !account.householdId || account.visibility === 'private') {
    return { canView: false, canViewTransactions: false, isOwner: false }
  }

  if (account.householdId !== user.householdId) {
    return { canView: false, canViewTransactions: false, isOwner: false }
  }

  return {
    canView: true,
    canViewTransactions: account.visibility !== 'balance_only',
    isOwner: false,
  }
}

export async function requireHouseholdOwner(db: DB, userId: string, householdId: string): Promise<void> {
  const row = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.householdId, householdId),
        eq(users.role, 'owner'),
      ),
    )
    .get()

  if (!row) {
    throw createError({ statusCode: 403, statusMessage: 'Household owner access required' })
  }
}

export function serializeHousehold(household: Household, members: HouseholdMember[]): HouseholdResponse {
  return {
    id: household.id,
    name: household.name,
    members: members.map(member => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role === 'partner' ? 'partner' : 'owner',
      createdAt: member.createdAt,
    })),
    createdAt: household.createdAt,
  }
}
