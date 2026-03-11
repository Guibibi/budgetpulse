import type Database from 'better-sqlite3'
import type { Mock } from 'vitest'
import { createTestDb } from '../../helpers/test-db'
import { lmAccountExtras, lmAccountsCache, users } from '../../../server/database/schema'

const mocks = vi.hoisted(() => ({
  useDB: vi.fn(),
}))

vi.mock('../../../server/utils/db', () => ({
  useDB: mocks.useDB,
}))

const USER_ID = 'user-debt'
const NOW = '2026-03-09T12:00:00.000Z'

describe('debt endpoints', () => {
  let sqlite: Database
  let db: ReturnType<typeof createTestDb>['db']

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
    vi.resetModules()

    const testDb = createTestDb()
    sqlite = testDb.sqlite
    db = testDb.db

    mocks.useDB.mockReturnValue(db)
    globalThis.requireUserSession = vi.fn().mockResolvedValue({ user: { id: USER_ID } })
    globalThis.readBody = vi.fn()
    globalThis.getQuery = vi.fn()

    await db.insert(users).values({
      id: USER_ID,
      name: 'Debt User',
      email: 'debt@example.com',
      passwordHash: 'hash',
      createdAt: NOW,
    })

    await db.insert(lmAccountsCache).values([
      {
        lmAccountId: 1001,
        userId: USER_ID,
        name: 'Card One',
        type: 'credit',
        balance: 100000,
        currency: 'usd',
        institutionName: 'Bank One',
        creditLimit: 200000,
        isPlaid: true,
        lastUpdated: NOW,
      },
      {
        lmAccountId: 1002,
        userId: USER_ID,
        name: 'Card Two',
        type: 'credit',
        balance: 50000,
        currency: 'usd',
        institutionName: 'Bank Two',
        creditLimit: 100000,
        isPlaid: true,
        lastUpdated: NOW,
      },
      {
        lmAccountId: 1003,
        userId: USER_ID,
        name: 'Refund Card',
        type: 'credit',
        balance: 0,
        currency: 'usd',
        institutionName: 'Bank Three',
        creditLimit: 50000,
        isPlaid: true,
        lastUpdated: NOW,
      },
      {
        lmAccountId: 1004,
        userId: USER_ID,
        name: 'Checking',
        type: 'cash',
        balance: 500000,
        currency: 'usd',
        institutionName: 'Bank Four',
        creditLimit: null,
        isPlaid: true,
        lastUpdated: NOW,
      },
    ])

    await db.insert(lmAccountExtras).values([
      {
        lmAccountId: 1001,
        userId: USER_ID,
        interestRate: 0.24,
        peakBalance: 120000,
        lastUpdated: NOW,
      },
      {
        lmAccountId: 1002,
        userId: USER_ID,
        interestRate: 0.12,
        peakBalance: 60000,
        lastUpdated: NOW,
      },
      {
        lmAccountId: 1003,
        userId: USER_ID,
        interestRate: 0.18,
        peakBalance: 50000,
        lastUpdated: NOW,
      },
    ])
  })

  afterEach(() => {
    sqlite.close()
    vi.useRealTimers()
  })

  it('returns debt overview with per-card and aggregate metrics', async () => {
    const { default: handler } = await import('../../../server/api/debt/overview.get')
    const result = await handler({} as never)

    expect(result.totalDebt).toBe(1500)
    expect(result.totalMinPayment).toBe(30)
    expect(result.totalCreditLimit).toBe(3500)
    expect(result.monthlyInterestEstimate).toBe(25)
    expect(result.totalUtilization).toBeCloseTo(42.86, 2)
    expect(result.highestEverDebt).toBe(2300)
    expect(result.cards).toHaveLength(3)
    const refundCard = result.cards.find((card: { id: string }) => card.id === '1003')
    expect(refundCard).toMatchObject({
      balance: 0,
      minimumPayment: 0,
      monthlyInterest: 0,
      dailyInterest: 0,
    })
  })

  it('runs payoff simulation and validates minimum payment floor', async () => {
    ;(globalThis.readBody as Mock).mockResolvedValue({
      monthlyPayment: 80,
      strategy: 'avalanche',
    })

    const { default: handler } = await import('../../../server/api/debt/simulate.post')
    const result = await handler({} as never)

    expect(result.strategy).toBe('avalanche')
    expect(result.totalMonths).toBeGreaterThan(0)
    expect(result.timeline.length).toBe(result.totalMonths)

    ;(globalThis.readBody as Mock).mockResolvedValue({
      monthlyPayment: 20,
      strategy: 'avalanche',
    })

    await expect(handler({} as never)).rejects.toMatchObject({
      statusCode: 400,
    })
  })

  it('compares avalanche vs snowball for the same payment amount', async () => {
    ;(globalThis.getQuery as Mock).mockReturnValue({
      monthlyPayment: '80',
    })

    const { default: handler } = await import('../../../server/api/debt/compare.get')
    const result = await handler({} as never)

    expect(result.monthlyPayment).toBe(80)
    expect(result.recommendation).toBe('avalanche')
    expect(result.interestSaved).toBeGreaterThanOrEqual(0)
  })

  it('recommends snowball when comparison outcomes favor snowball', async () => {
    vi.doMock('../../../server/utils/debt-simulator', async () => {
      const actual = await vi.importActual<typeof import('../../../server/utils/debt-simulator')>(
        '../../../server/utils/debt-simulator',
      )

      return {
        ...actual,
        simulatePayoff: vi.fn((_cards, _monthlyPayment, strategy) => (
          strategy === 'avalanche'
            ? {
                totalMonths: 15,
                payoffDate: '2027-06',
                totalInterestPaid: 320,
                totalPaid: 1820,
                timeline: [],
                capped: false,
              }
            : {
                totalMonths: 13,
                payoffDate: '2027-04',
                totalInterestPaid: 280,
                totalPaid: 1780,
                timeline: [],
                capped: false,
              }
        )),
      }
    })

    ;(globalThis.getQuery as Mock).mockReturnValue({
      monthlyPayment: '80',
    })

    const { default: handler } = await import('../../../server/api/debt/compare.get')
    const result = await handler({} as never)

    expect(result.interestSaved).toBe(-40)
    expect(result.timeDifference).toBe(-2)
    expect(result.recommendation).toBe('snowball')

    vi.doUnmock('../../../server/utils/debt-simulator')
  })

  it('returns required payment for a target month', async () => {
    ;(globalThis.getQuery as Mock).mockReturnValue({
      targetMonth: '2026-12',
      strategy: 'avalanche',
    })

    const { default: handler } = await import('../../../server/api/debt/required-payment.get')
    const result = await handler({} as never)

    expect(result.targetMonth).toBe('2026-12')
    expect(result.requiredMonthlyPayment).toBeGreaterThanOrEqual(30)
    expect(result.projectedPayoffDate <= result.targetMonth).toBe(true)
    expect(result.feasible).toBe(true)
  })

  it('validates target month for required payment endpoint', async () => {
    ;(globalThis.getQuery as Mock).mockReturnValue({
      targetMonth: '2026-03',
    })

    const { default: handler } = await import('../../../server/api/debt/required-payment.get')

    await expect(handler({} as never)).rejects.toMatchObject({
      statusCode: 400,
    })
  })
})
