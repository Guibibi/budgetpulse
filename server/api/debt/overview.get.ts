import { and, eq } from 'drizzle-orm'
import { accounts } from '../../database/schema'
import { useDB } from '../../utils/db'
import { calculateMinimumPayment, calculateMonthlyInterest } from '../../utils/debt-simulator'

function roundCurrency(value: number) {
  return Math.round(value * 100) / 100
}

function roundPercent(value: number) {
  return Math.round(value * 100) / 100
}

export default defineEventHandler(async (event) => {
  const { user: sessionUser } = await requireUserSession(event)
  const db = useDB()

  const creditCards = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, sessionUser.id), eq(accounts.type, 'credit_card')))

  const cards = creditCards
    .map((card) => {
      // Only negative balances are debt; positive balances are card credits.
      const balanceCents = card.balance < 0 ? Math.abs(card.balance) : 0
      const balance = balanceCents / 100
      const aprDecimal = card.interestRate ?? 0
      const monthlyInterest = calculateMonthlyInterest(balance, aprDecimal)
      const dailyInterest = aprDecimal > 0 ? (balance * aprDecimal) / 365 : 0
      const minimumPayment = calculateMinimumPayment(balanceCents) / 100
      const creditLimit = card.creditLimit != null ? card.creditLimit / 100 : null
      const utilization = creditLimit && creditLimit > 0
        ? roundPercent((balance / creditLimit) * 100)
        : null

      return {
        id: card.id,
        name: card.name,
        balance: roundCurrency(balance),
        creditLimit,
        utilization,
        interestRate: roundPercent(aprDecimal * 100),
        minimumPayment: roundCurrency(minimumPayment),
        monthlyInterest: roundCurrency(monthlyInterest),
        dailyInterest: roundCurrency(dailyInterest),
        peakBalance: Math.max(balanceCents, card.peakBalance ?? 0) / 100,
      }
    })
    .sort((a, b) => b.balance - a.balance || b.interestRate - a.interestRate)

  const totalDebt = cards.reduce((sum, card) => sum + card.balance, 0)
  const totalMinPayment = cards.reduce((sum, card) => sum + card.minimumPayment, 0)
  const totalCreditLimit = cards.reduce((sum, card) => sum + (card.creditLimit ?? 0), 0)
  const monthlyInterestEstimate = cards.reduce((sum, card) => sum + card.monthlyInterest, 0)
  const highestEverDebt = cards.reduce((sum, card) => sum + card.peakBalance, 0)

  return {
    totalDebt: roundCurrency(totalDebt),
    totalMinPayment: roundCurrency(totalMinPayment),
    totalCreditLimit: roundCurrency(totalCreditLimit),
    totalUtilization: totalCreditLimit > 0 ? roundPercent((totalDebt / totalCreditLimit) * 100) : 0,
    monthlyInterestEstimate: roundCurrency(monthlyInterestEstimate),
    highestEverDebt: roundCurrency(highestEverDebt || totalDebt),
    cards: cards.map(({ peakBalance: _peakBalance, ...card }) => card),
  }
})
