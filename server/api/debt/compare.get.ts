import { and, eq, lt } from 'drizzle-orm'
import { accounts } from '../../database/schema'
import { useDB } from '../../utils/db'
import { calculateMinimumPayment, simulatePayoff, type CardDebt } from '../../utils/debt-simulator'

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const query = getQuery(event)
  const monthlyPayment = typeof query.monthlyPayment === 'string'
    ? Number(query.monthlyPayment)
    : Number.NaN

  if (!Number.isFinite(monthlyPayment) || monthlyPayment <= 0) {
    throw createError({
      statusCode: 400,
      statusMessage: 'monthlyPayment query param is required and must be greater than 0.',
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

  const avalanche = simulatePayoff(cards, monthlyPayment, 'avalanche')
  const snowball = simulatePayoff(cards, monthlyPayment, 'snowball')

  if (avalanche.capped || snowball.capped) {
    throw createError({
      statusCode: 422,
      statusMessage: 'Simulation reached the 360-month limit before all debt was paid off.',
    })
  }

  const interestSaved = roundCurrency(snowball.totalInterestPaid - avalanche.totalInterestPaid)
  const timeDifference = snowball.totalMonths - avalanche.totalMonths
  const recommendation = interestSaved > 0
    ? 'avalanche'
    : interestSaved < 0
      ? 'snowball'
      : timeDifference > 0
        ? 'avalanche'
        : 'snowball'

  return {
    monthlyPayment: roundCurrency(monthlyPayment),
    avalanche: {
      totalMonths: avalanche.totalMonths,
      payoffDate: avalanche.payoffDate,
      totalInterestPaid: avalanche.totalInterestPaid,
      totalPaid: avalanche.totalPaid,
    },
    snowball: {
      totalMonths: snowball.totalMonths,
      payoffDate: snowball.payoffDate,
      totalInterestPaid: snowball.totalInterestPaid,
      totalPaid: snowball.totalPaid,
    },
    interestSaved,
    timeDifference,
    recommendation,
  }
})
