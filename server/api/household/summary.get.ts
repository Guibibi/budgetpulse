import { and, eq, gte, inArray, lt, ne, or } from 'drizzle-orm'
import {
  accounts,
  categories,
  householdSplitDefaults,
  recurringExpenses,
  savingsBuckets,
  transactions,
  users,
} from '../../database/schema'
import { useDB } from '../../utils/db'
import { getAccessibleAccountIds, getHouseholdWithMembers } from '../../utils/household'

function minPaymentForBalance(balanceCents: number): number {
  if (balanceCents <= 0) return 0
  return Math.max(Math.round(balanceCents * 0.02), 1000)
}

function monthWindow(now = new Date()) {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  return {
    monthStartStr: monthStart.toISOString().slice(0, 10),
    nextMonthStartStr: nextMonthStart.toISOString().slice(0, 10),
  }
}

async function computePulseForUser(
  db: ReturnType<typeof useDB>,
  userId: string,
  householdId: string,
): Promise<number> {
  const accountIds = await getAccessibleAccountIds(db, userId, householdId)

  const accountRows = accountIds.length > 0
    ? await db
        .select({
          id: accounts.id,
          type: accounts.type,
          balance: accounts.balance,
        })
        .from(accounts)
        .where(inArray(accounts.id, accountIds))
    : []

  const checkingBalanceCents = accountRows
    .filter(account => account.type === 'checking')
    .reduce((sum, account) => sum + account.balance, 0)

  const today = new Date()
  const in14Days = new Date(today)
  in14Days.setUTCDate(in14Days.getUTCDate() + 14)

  const todayStr = today.toISOString().slice(0, 10)
  const in14DaysStr = in14Days.toISOString().slice(0, 10)

  const upcomingBillsRows = accountIds.length > 0
    ? await db
        .select({ amount: recurringExpenses.amount })
        .from(recurringExpenses)
        .where(
          and(
            inArray(recurringExpenses.accountId, accountIds),
            gte(recurringExpenses.nextDue, todayStr),
            lt(recurringExpenses.nextDue, in14DaysStr),
          ),
        )
    : []

  const upcomingBillsCents = upcomingBillsRows.reduce((sum, row) => sum + Math.abs(row.amount), 0)

  const minDebtPaymentsCents = accountRows
    .filter(account => account.type === 'credit_card')
    .reduce((sum, account) => sum + minPaymentForBalance(Math.abs(account.balance)), 0)

  const activeBuckets = await db
    .select({ monthlyContribution: savingsBuckets.monthlyContribution })
    .from(savingsBuckets)
    .where(
      and(
        eq(savingsBuckets.status, 'active'),
        or(
          eq(savingsBuckets.userId, userId),
          eq(savingsBuckets.householdId, householdId),
        ),
      ),
    )

  const savingsContributionsCents = activeBuckets.reduce((sum, bucket) => sum + bucket.monthlyContribution, 0)

  const pendingRows = accountIds.length > 0
    ? await db
        .select({ amount: transactions.amount })
        .from(transactions)
        .where(
          and(
            inArray(transactions.accountId, accountIds),
            eq(transactions.isPending, true),
            lt(transactions.amount, 0),
          ),
        )
    : []

  const pendingCents = pendingRows.reduce((sum, row) => sum + Math.abs(row.amount), 0)

  const pulseCents =
    checkingBalanceCents -
    upcomingBillsCents -
    minDebtPaymentsCents -
    savingsContributionsCents -
    pendingCents

  return pulseCents / 100
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const dbUser = await db
    .select({
      householdId: users.householdId,
    })
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get()

  if (!dbUser?.householdId) {
    return {
      combinedPulse: 0,
      members: [],
      sharedAccountCount: 0,
      sharedExpensesThisMonth: {
        total: 0,
        byMember: [],
        difference: 0,
      },
      sharedBudgetStatus: {
        totalBudgeted: 0,
        totalSpent: 0,
        percentUsed: 0,
      },
      sharedAccounts: [],
      sharedSavingsGoals: [],
    }
  }

  const { household, members } = await getHouseholdWithMembers(db, dbUser.householdId)
  const memberIds = members.map(member => member.id)

  const sharedAccounts = await db
    .select({
      id: accounts.id,
      userId: accounts.userId,
      name: accounts.name,
      type: accounts.type,
      visibility: accounts.visibility,
      balance: accounts.balance,
      ownerName: users.name,
    })
    .from(accounts)
    .leftJoin(users, eq(users.id, accounts.userId))
    .where(
      and(
        eq(accounts.householdId, household.id),
        ne(accounts.visibility, 'private'),
      ),
    )

  const sharedAccountIds = sharedAccounts.map(account => account.id)
  const sharedCheckingBalanceCents = sharedAccounts
    .filter(account => account.type === 'checking')
    .reduce((sum, account) => sum + account.balance, 0)

  const now = new Date()
  const in14Days = new Date(now)
  in14Days.setUTCDate(in14Days.getUTCDate() + 14)
  const todayStr = now.toISOString().slice(0, 10)
  const in14DaysStr = in14Days.toISOString().slice(0, 10)
  const { monthStartStr, nextMonthStartStr } = monthWindow(now)

  const sharedUpcomingRows = sharedAccountIds.length > 0
    ? await db
        .select({ amount: recurringExpenses.amount })
        .from(recurringExpenses)
        .where(
          and(
            inArray(recurringExpenses.accountId, sharedAccountIds),
            gte(recurringExpenses.nextDue, todayStr),
            lt(recurringExpenses.nextDue, in14DaysStr),
          ),
        )
    : []

  const sharedUpcomingBillsCents = sharedUpcomingRows.reduce((sum, row) => sum + Math.abs(row.amount), 0)

  const sharedMinDebtPaymentsCents = sharedAccounts
    .filter(account => account.type === 'credit_card')
    .reduce((sum, account) => sum + minPaymentForBalance(Math.abs(account.balance)), 0)

  const sharedPendingRows = sharedAccountIds.length > 0
    ? await db
        .select({ amount: transactions.amount })
        .from(transactions)
        .where(
          and(
            inArray(transactions.accountId, sharedAccountIds),
            eq(transactions.isPending, true),
            lt(transactions.amount, 0),
          ),
        )
    : []

  const sharedPendingCents = sharedPendingRows.reduce((sum, row) => sum + Math.abs(row.amount), 0)

  const sharedSavingsRows = await db
    .select({
      id: savingsBuckets.id,
      name: savingsBuckets.name,
      icon: savingsBuckets.icon,
      currentAmount: savingsBuckets.currentAmount,
      targetAmount: savingsBuckets.targetAmount,
      monthlyContribution: savingsBuckets.monthlyContribution,
      status: savingsBuckets.status,
    })
    .from(savingsBuckets)
    .where(eq(savingsBuckets.householdId, household.id))

  const sharedSavingsContributionsCents = sharedSavingsRows
    .filter(bucket => bucket.status === 'active')
    .reduce((sum, bucket) => sum + bucket.monthlyContribution, 0)

  const combinedPulseCents =
    sharedCheckingBalanceCents -
    sharedUpcomingBillsCents -
    sharedMinDebtPaymentsCents -
    sharedSavingsContributionsCents -
    sharedPendingCents

  const memberPulseRows = await Promise.all(
    members.map(async member => ({
      id: member.id,
      name: member.name,
      personalPulse: await computePulseForUser(db, member.id, household.id),
    })),
  )

  const splitDefaults = await db
    .select({
      categoryId: householdSplitDefaults.categoryId,
      splitType: householdSplitDefaults.splitType,
      customPercentage: householdSplitDefaults.customPercentage,
    })
    .from(householdSplitDefaults)
    .where(eq(householdSplitDefaults.householdId, household.id))

  const globalDefault = splitDefaults.find(item => item.categoryId === null) ?? null
  const categorySplitMap = new Map(
    splitDefaults
      .filter(item => item.categoryId !== null)
      .map(item => [item.categoryId as string, item]),
  )

  const sharedMonthTxRows = sharedAccountIds.length > 0
    ? await db
        .select({
          amount: transactions.amount,
          splitType: transactions.splitType,
          assignedTo: transactions.assignedTo,
          categoryId: transactions.categoryId,
          payerUserId: accounts.userId,
        })
        .from(transactions)
        .innerJoin(accounts, eq(accounts.id, transactions.accountId))
        .where(
          and(
            inArray(transactions.accountId, sharedAccountIds),
            gte(transactions.date, monthStartStr),
            lt(transactions.date, nextMonthStartStr),
            lt(transactions.amount, 0),
          ),
        )
    : []

  const ownerId = members.find(member => member.role === 'owner')?.id ?? null
  const memberCoveredById = new Map(memberIds.map(id => [id, 0]))

  for (const tx of sharedMonthTxRows) {
    const absAmount = Math.abs(tx.amount)
    const splitRule = tx.categoryId ? categorySplitMap.get(tx.categoryId) : null
    const effectiveSplitType = tx.splitType ?? splitRule?.splitType ?? globalDefault?.splitType ?? 'equal'
    const customPercentage =
      splitRule?.customPercentage ??
      globalDefault?.customPercentage ??
      0.5

    if (effectiveSplitType === 'equal') {
      const perMember = absAmount / Math.max(memberIds.length, 1)
      for (const memberId of memberIds) {
        memberCoveredById.set(memberId, (memberCoveredById.get(memberId) ?? 0) + perMember)
      }
      continue
    }

    if (effectiveSplitType === 'custom' && ownerId) {
      const ownerShare = absAmount * customPercentage
      const partnerShare = absAmount - ownerShare
      memberCoveredById.set(ownerId, (memberCoveredById.get(ownerId) ?? 0) + ownerShare)

      const partner = members.find(member => member.id !== ownerId)
      if (partner) {
        memberCoveredById.set(partner.id, (memberCoveredById.get(partner.id) ?? 0) + partnerShare)
      }
      continue
    }

    const assignedMemberId = tx.assignedTo ?? tx.payerUserId
    if (memberCoveredById.has(assignedMemberId)) {
      memberCoveredById.set(
        assignedMemberId,
        (memberCoveredById.get(assignedMemberId) ?? 0) + absAmount,
      )
    }
  }

  const byMember = members.map(member => ({
    userId: member.id,
    name: member.name,
    amount: (memberCoveredById.get(member.id) ?? 0) / 100,
  }))

  const sharedTotalExpenses = sharedMonthTxRows.reduce((sum, row) => sum + Math.abs(row.amount), 0)
  const ownerAmount = ownerId ? (memberCoveredById.get(ownerId) ?? 0) : 0
  const partnerAmount = memberIds
    .filter(memberId => memberId !== ownerId)
    .reduce((sum, memberId) => sum + (memberCoveredById.get(memberId) ?? 0), 0)

  const sharedCategoryRows = await db
    .select({ id: categories.id, budgetAmount: categories.budgetAmount })
    .from(categories)
    .where(eq(categories.householdId, household.id))

  const sharedCategoryIds = sharedCategoryRows.map(row => row.id)
  const sharedBudgetedCents = sharedCategoryRows.reduce((sum, row) => sum + row.budgetAmount, 0)

  const sharedBudgetTxRows =
    sharedAccountIds.length > 0 && sharedCategoryIds.length > 0
      ? await db
          .select({ amount: transactions.amount })
          .from(transactions)
          .where(
            and(
              inArray(transactions.accountId, sharedAccountIds),
              inArray(transactions.categoryId, sharedCategoryIds),
              gte(transactions.date, monthStartStr),
              lt(transactions.date, nextMonthStartStr),
              lt(transactions.amount, 0),
            ),
          )
      : []

  const sharedBudgetSpentCents = sharedBudgetTxRows.reduce((sum, row) => sum + Math.abs(row.amount), 0)
  const sharedBudgetPercent = sharedBudgetedCents > 0
    ? (sharedBudgetSpentCents / sharedBudgetedCents) * 100
    : 0

  return {
    combinedPulse: combinedPulseCents / 100,
    members: memberPulseRows,
    sharedAccountCount: sharedAccounts.length,
    sharedExpensesThisMonth: {
      total: sharedTotalExpenses / 100,
      byMember,
      difference: (ownerAmount - partnerAmount) / 100,
    },
    sharedBudgetStatus: {
      totalBudgeted: sharedBudgetedCents / 100,
      totalSpent: sharedBudgetSpentCents / 100,
      percentUsed: sharedBudgetPercent,
    },
    sharedAccounts: sharedAccounts.map(account => ({
      id: account.id,
      name: account.name,
      type: account.type,
      visibility: account.visibility,
      balance: account.balance / 100,
      ownerName: account.ownerName,
    })),
    sharedSavingsGoals: sharedSavingsRows.map(bucket => ({
      id: bucket.id,
      name: bucket.name,
      icon: bucket.icon,
      currentAmount: bucket.currentAmount / 100,
      targetAmount: bucket.targetAmount / 100,
      monthlyContribution: bucket.monthlyContribution / 100,
      progress: bucket.targetAmount > 0 ? Math.min(100, (bucket.currentAmount / bucket.targetAmount) * 100) : 0,
      status: bucket.status,
    })),
  }
})
