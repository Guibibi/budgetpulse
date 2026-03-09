import { and, eq, lt } from 'drizzle-orm'
import { accounts } from '../../database/schema'
import { useDB } from '../../utils/db'
import {
  calculateMinimumPayment,
  simulatePayoff,
  type CardDebt,
  type DebtStrategy,
} from '../../utils/debt-simulator'

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100
}

function parseStrategy(value: unknown): DebtStrategy {
  return value === 'snowball' ? 'snowball' : 'avalanche'
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const body = await readBody(event)
  const monthlyPayment = typeof body?.monthlyPayment === 'number' ? body.monthlyPayment : Number.NaN
  const strategy = parseStrategy(body?.strategy)

  if (!Number.isFinite(monthlyPayment) || monthlyPayment <= 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'monthlyPayment must be a number greater than 0.',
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

  const totalMinimumPayment = cards.reduce((sum, card) => sum + card.minimumPayment, 0)

  if (cards.length > 0 && monthlyPayment < totalMinimumPayment) {
    throw createError({
      statusCode: 400,
      statusMessage: `monthlyPayment must be at least ${roundCurrency(totalMinimumPayment).toFixed(2)}.`,
      data: {
        minimumRequired: roundCurrency(totalMinimumPayment),
      },
    })
  }

  const simulation = simulatePayoff(cards, monthlyPayment, strategy)

  if (simulation.capped) {
    throw createError({
      statusCode: 422,
      statusMessage: 'Simulation reached the 360-month limit before all debt was paid off.',
    })
  }

  return {
    strategy,
    monthlyPayment: roundCurrency(monthlyPayment),
    totalMonths: simulation.totalMonths,
    payoffDate: simulation.payoffDate,
    totalInterestPaid: simulation.totalInterestPaid,
    totalPaid: simulation.totalPaid,
    timeline: simulation.timeline,
  }
})
