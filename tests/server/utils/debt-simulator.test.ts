import {
  calculateMinimumPayment,
  simulatePayoff,
  type CardDebt,
} from '../../../server/utils/debt-simulator'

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
})
