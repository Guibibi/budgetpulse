export type DebtStrategy = 'avalanche' | 'snowball'

export interface CardDebt {
  id: string
  name: string
  balance: number
  apr: number
  minimumPayment: number
}

interface WorkingCard extends CardDebt {
  balanceCents: number
  minimumPaymentCents: number
}

interface MonthCardPayment {
  cardId: string
  cardName: string
  payment: number
  interestCharged: number
  principalPaid: number
  remainingBalance: number
}

interface MonthSnapshot {
  month: string
  totalBalance: number
  payments: MonthCardPayment[]
}

export interface SimulationResult {
  totalMonths: number
  payoffDate: string
  totalInterestPaid: number
  totalPaid: number
  timeline: MonthSnapshot[]
  capped: boolean
}

const MAX_SIMULATION_MONTHS = 360
const MINIMUM_PAYMENT_RATE = 0.02
const MINIMUM_PAYMENT_FLOOR_CENTS = 1000

function dollarsToCents(value: number): number {
  return Math.round(value * 100)
}

function centsToDollars(value: number): number {
  return Math.round(value) / 100
}

function isPaidOff(cards: WorkingCard[]) {
  return cards.every(card => card.balanceCents <= 0)
}

function getMonthKey(offsetMonths: number): string {
  const now = new Date()
  const monthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offsetMonths, 1))
  const year = monthDate.getUTCFullYear()
  const month = String(monthDate.getUTCMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

function isOnOrBeforeMonth(left: string, right: string) {
  return left <= right
}

function sortCards(cards: WorkingCard[], strategy: DebtStrategy) {
  if (strategy === 'avalanche') {
    return [...cards].sort((a, b) =>
      b.apr - a.apr
      || b.balanceCents - a.balanceCents
      || a.name.localeCompare(b.name),
    )
  }

  return [...cards].sort((a, b) =>
    a.balanceCents - b.balanceCents
    || b.apr - a.apr
    || a.name.localeCompare(b.name),
  )
}

function calculateMonthlyInterestCents(balanceCents: number, apr: number): number {
  if (balanceCents <= 0 || apr <= 0) return 0
  return Math.round((balanceCents * apr) / 12)
}

export function calculateMinimumPayment(balanceCents: number): number {
  if (balanceCents <= 0) return 0
  const twoPercent = Math.round(balanceCents * MINIMUM_PAYMENT_RATE)
  return Math.min(balanceCents, Math.max(twoPercent, MINIMUM_PAYMENT_FLOOR_CENTS))
}

export function calculateMonthlyInterest(balanceDollars: number, apr: number): number {
  if (balanceDollars <= 0 || apr <= 0) return 0
  return (balanceDollars * apr) / 12
}

function normalizeCards(cards: CardDebt[]): WorkingCard[] {
  return cards
    .map(card => {
      const balanceCents = Math.max(0, dollarsToCents(card.balance))
      const minimumPaymentCents = Math.max(
        0,
        card.minimumPayment > 0
          ? dollarsToCents(card.minimumPayment)
          : calculateMinimumPayment(balanceCents),
      )

      return {
        ...card,
        apr: Number.isFinite(card.apr) ? Math.max(0, card.apr) : 0,
        balanceCents,
        minimumPaymentCents,
      }
    })
    .filter(card => card.balanceCents > 0)
}

export function simulatePayoff(
  cards: CardDebt[],
  monthlyPayment: number,
  strategy: DebtStrategy,
): SimulationResult {
  const workingCards = normalizeCards(cards)
  const monthlyPaymentCents = Math.max(0, dollarsToCents(monthlyPayment))

  if (workingCards.length === 0) {
    return {
      totalMonths: 0,
      payoffDate: getMonthKey(0),
      totalInterestPaid: 0,
      totalPaid: 0,
      timeline: [],
      capped: false,
    }
  }

  if (monthlyPaymentCents <= 0) {
    throw new Error('Monthly payment must be greater than $0.')
  }

  let totalInterestPaidCents = 0
  let totalPaidCents = 0
  const timeline: MonthSnapshot[] = []

  for (let monthIndex = 0; monthIndex < MAX_SIMULATION_MONTHS; monthIndex++) {
    if (isPaidOff(workingCards)) break

    const perCardMonth = new Map<string, {
      paymentCents: number
      interestCents: number
    }>()

    for (const card of workingCards) {
      if (card.balanceCents <= 0) continue
      const interestCents = calculateMonthlyInterestCents(card.balanceCents, card.apr)
      card.balanceCents += interestCents
      totalInterestPaidCents += interestCents
      perCardMonth.set(card.id, { paymentCents: 0, interestCents })
    }

    let remainingBudgetCents = monthlyPaymentCents

    for (const card of workingCards) {
      if (card.balanceCents <= 0 || remainingBudgetCents <= 0) continue
      const minPaymentCents = Math.min(card.balanceCents, card.minimumPaymentCents)
      const paymentCents = Math.min(minPaymentCents, remainingBudgetCents)
      if (paymentCents <= 0) continue

      card.balanceCents -= paymentCents
      remainingBudgetCents -= paymentCents
      totalPaidCents += paymentCents
      perCardMonth.get(card.id)!.paymentCents += paymentCents
    }

    while (remainingBudgetCents > 0) {
      const active = sortCards(
        workingCards.filter(card => card.balanceCents > 0),
        strategy,
      )
      const target = active[0]
      if (!target) break

      const paymentCents = Math.min(target.balanceCents, remainingBudgetCents)
      if (paymentCents <= 0) break

      target.balanceCents -= paymentCents
      remainingBudgetCents -= paymentCents
      totalPaidCents += paymentCents
      perCardMonth.get(target.id)!.paymentCents += paymentCents
    }

    const totalBalanceCents = workingCards.reduce((sum, card) => sum + Math.max(0, card.balanceCents), 0)
    const month = getMonthKey(monthIndex + 1)
    const payments = workingCards.map((card) => {
      const monthData = perCardMonth.get(card.id) ?? { paymentCents: 0, interestCents: 0 }
      return {
        cardId: card.id,
        cardName: card.name,
        payment: centsToDollars(monthData.paymentCents),
        interestCharged: centsToDollars(monthData.interestCents),
        principalPaid: centsToDollars(monthData.paymentCents - monthData.interestCents),
        remainingBalance: centsToDollars(Math.max(0, card.balanceCents)),
      }
    })

    timeline.push({
      month,
      totalBalance: centsToDollars(totalBalanceCents),
      payments,
    })
  }

  const capped = !isPaidOff(workingCards)
  const totalMonths = timeline.length
  const lastTimelineEntry = timeline[totalMonths - 1]

  return {
    totalMonths,
    payoffDate: lastTimelineEntry?.month ?? getMonthKey(0),
    totalInterestPaid: centsToDollars(totalInterestPaidCents),
    totalPaid: centsToDollars(totalPaidCents),
    timeline,
    capped,
  }
}

export interface RequiredPaymentResult {
  requiredMonthlyPayment: number
  projectedPayoffDate: string
  feasible: boolean
}

function canHitTargetMonth(
  cards: CardDebt[],
  paymentCents: number,
  strategy: DebtStrategy,
  targetMonth: string,
): { hit: boolean, payoffDate: string } {
  const result = simulatePayoff(cards, centsToDollars(paymentCents), strategy)
  const hit = !result.capped && isOnOrBeforeMonth(result.payoffDate, targetMonth)
  return { hit, payoffDate: result.payoffDate }
}

function estimateOneMonthPayoffCents(cards: CardDebt[]): number {
  const normalized = normalizeCards(cards)
  const totalBalanceCents = normalized.reduce((sum, card) => sum + card.balanceCents, 0)
  const firstMonthInterestCents = normalized.reduce((sum, card) => (
    sum + calculateMonthlyInterestCents(card.balanceCents, card.apr)
  ), 0)
  return totalBalanceCents + firstMonthInterestCents
}

export function calculateRequiredMonthlyPayment(
  cards: CardDebt[],
  targetMonth: string,
  strategy: DebtStrategy,
): RequiredPaymentResult {
  const normalized = normalizeCards(cards)
  if (normalized.length === 0) {
    return {
      requiredMonthlyPayment: 0,
      projectedPayoffDate: getMonthKey(0),
      feasible: true,
    }
  }

  const minimumPaymentCents = normalized.reduce((sum, card) => sum + card.minimumPaymentCents, 0)
  const minimumAttempt = canHitTargetMonth(cards, minimumPaymentCents, strategy, targetMonth)
  if (minimumAttempt.hit) {
    return {
      requiredMonthlyPayment: centsToDollars(minimumPaymentCents),
      projectedPayoffDate: minimumAttempt.payoffDate,
      feasible: true,
    }
  }

  let low = minimumPaymentCents
  let high = Math.max(low, estimateOneMonthPayoffCents(cards))
  const highAttempt = canHitTargetMonth(cards, high, strategy, targetMonth)
  if (!highAttempt.hit) {
    return {
      requiredMonthlyPayment: centsToDollars(high),
      projectedPayoffDate: highAttempt.payoffDate,
      feasible: false,
    }
  }

  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    const attempt = canHitTargetMonth(cards, mid, strategy, targetMonth)
    if (attempt.hit) {
      high = mid
    } else {
      low = mid + 1
    }
  }

  const finalAttempt = canHitTargetMonth(cards, low, strategy, targetMonth)
  return {
    requiredMonthlyPayment: centsToDollars(low),
    projectedPayoffDate: finalAttempt.payoffDate,
    feasible: finalAttempt.hit,
  }
}
