import {
  calculateRequiredMonthlyPayment,
  calculateMinimumPayment,
  simulatePayoff,
  type CardDebt,
} from '../../../server/utils/debt-simulator'

function monthFromNow(offsetMonths: number) {
  const now = new Date()
  const monthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offsetMonths, 1))
  const year = monthDate.getUTCFullYear()
  const month = String(monthDate.getUTCMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

describe('debt simulator', () => {
  it('calculates minimum payment with 2% floor at $10', () => {
    expect(calculateMinimumPayment(0)).toBe(0)
    expect(calculateMinimumPayment(5000)).toBe(1000)
    expect(calculateMinimumPayment(200000)).toBe(4000)
  })

  it('avalanche pays less interest than snowball on mixed APR cards', () => {
    const cards: CardDebt[] = [
      {
        id: 'card-high-apr',
        name: 'High APR Card',
        balance: 1000,
        apr: 0.2499,
        minimumPayment: 25,
      },
      {
        id: 'card-low-apr',
        name: 'Low APR Card',
        balance: 300,
        apr: 0.0599,
        minimumPayment: 10,
      },
    ]

    const avalanche = simulatePayoff(cards, 150, 'avalanche')
    const snowball = simulatePayoff(cards, 150, 'snowball')

    expect(avalanche.capped).toBe(false)
    expect(snowball.capped).toBe(false)
    expect(avalanche.totalInterestPaid).toBeLessThan(snowball.totalInterestPaid)
    expect(avalanche.totalMonths).toBeLessThanOrEqual(snowball.totalMonths)
  })

  it('marks simulation as capped at 360 months when payment cannot retire debt', () => {
    const cards: CardDebt[] = [
      {
        id: 'card-1',
        name: 'Card 1',
        balance: 5000,
        apr: 0.2999,
        minimumPayment: 100,
      },
    ]

    const result = simulatePayoff(cards, 20, 'avalanche')

    expect(result.capped).toBe(true)
    expect(result.totalMonths).toBe(360)
  })

  it('computes a required payment that reaches the target payoff month', () => {
    const cards: CardDebt[] = [
      {
        id: 'card-1',
        name: 'Card 1',
        balance: 1200,
        apr: 0.21,
        minimumPayment: 24,
      },
      {
        id: 'card-2',
        name: 'Card 2',
        balance: 600,
        apr: 0.12,
        minimumPayment: 12,
      },
    ]

    const targetMonth = monthFromNow(18)
    const required = calculateRequiredMonthlyPayment(cards, targetMonth, 'avalanche')
    const outcome = simulatePayoff(cards, required.requiredMonthlyPayment, 'avalanche')

    expect(required.feasible).toBe(true)
    expect(required.requiredMonthlyPayment).toBeGreaterThanOrEqual(36)
    expect(outcome.capped).toBe(false)
    expect(outcome.payoffDate <= targetMonth).toBe(true)
  })

  it('requires a higher payment for earlier target payoff months', () => {
    const cards: CardDebt[] = [
      {
        id: 'card-1',
        name: 'Card 1',
        balance: 3000,
        apr: 0.22,
        minimumPayment: 60,
      },
      {
        id: 'card-2',
        name: 'Card 2',
        balance: 2000,
        apr: 0.16,
        minimumPayment: 40,
      },
    ]

    const laterTarget = monthFromNow(24)
    const earlierTarget = monthFromNow(12)
    const forLater = calculateRequiredMonthlyPayment(cards, laterTarget, 'avalanche')
    const forEarlier = calculateRequiredMonthlyPayment(cards, earlierTarget, 'avalanche')

    expect(forLater.feasible).toBe(true)
    expect(forEarlier.feasible).toBe(true)
    expect(forEarlier.requiredMonthlyPayment).toBeGreaterThan(forLater.requiredMonthlyPayment)
  })
})
