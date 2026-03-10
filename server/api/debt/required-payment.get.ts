import { and, eq, lt } from 'drizzle-orm'
import { accounts } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  calculateMinimumPayment,
  calculateRequiredMonthlyPayment,
  type CardDebt,
  type DebtStrategy,
} from '../../utils/debt-simulator'

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/
const MAX_TARGET_MONTHS_OUT = 360

function parseStrategy(value: unknown): DebtStrategy {
  return value === 'snowball' ? 'snowball' : 'avalanche'
}

function getMonthKey(offsetMonths: number): string {
  const now = new Date()
  const monthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offsetMonths, 1))
  const year = monthDate.getUTCFullYear()
  const month = String(monthDate.getUTCMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const query = getQuery(event)

  const targetMonth = typeof query.targetMonth === 'string' ? query.targetMonth : ''
  const strategy = parseStrategy(query.strategy)

  if (!MONTH_PATTERN.test(targetMonth)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'targetMonth query param is required in YYYY-MM format.',
    })
  }

  const earliestTargetMonth = getMonthKey(1)
  const latestTargetMonth = getMonthKey(MAX_TARGET_MONTHS_OUT)

  if (targetMonth < earliestTargetMonth || targetMonth > latestTargetMonth) {
    throw createError({
      statusCode: 400,
      statusMessage: `targetMonth must be between ${earliestTargetMonth} and ${latestTargetMonth}.`,
      data: {
        earliestTargetMonth,
        latestTargetMonth,
      },
    })
  }

  const db = useDB()
  const creditCards = await db
    .select()
    .from(accounts)
    .where(
      and(
        eq(accounts.userId, sessionUser.id),
        eq(accounts.type, 'credit_card'),
        lt(accounts.balance, 0),
      ),
    )

  const cards: CardDebt[] = creditCards.map(card => {
    const balanceCents = Math.abs(card.balance)
    return {
      id: card.id,
      name: card.name,
      balance: balanceCents / 100,
      apr: card.interestRate ?? 0,
      minimumPayment: calculateMinimumPayment(balanceCents) / 100,
    }
  })

  const required = calculateRequiredMonthlyPayment(cards, targetMonth, strategy)

  if (!required.feasible) {
    throw createError({
      statusCode: 422,
      statusMessage: 'Could not find a monthly payment that reaches the target month within simulation limits.',
    })
  }

  return {
    strategy,
    targetMonth,
    requiredMonthlyPayment: roundCurrency(required.requiredMonthlyPayment),
    projectedPayoffDate: required.projectedPayoffDate,
    feasible: required.feasible,
  }
})
