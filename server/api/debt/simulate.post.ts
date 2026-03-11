import {
  calculateMinimumPayment,
  simulatePayoff,
  type CardDebt,
  type DebtStrategy,
} from '../../utils/debt-simulator'
import { useDB } from '../../utils/db'
import { getLMDebtCards } from '../../utils/lm-debt'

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
  const creditCards = await getLMDebtCards(db, sessionUser.id)

  const cards: CardDebt[] = creditCards
    .filter(card => card.balanceCents > 0)
    .map(card => ({
      id: card.id,
      name: card.name,
      balance: card.balanceCents / 100,
      apr: card.aprDecimal,
      minimumPayment: calculateMinimumPayment(card.balanceCents) / 100,
    }))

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
