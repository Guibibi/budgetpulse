const LM_API_BASE = 'https://api.lunchmoney.dev/v2'
const DEFAULT_RATE_LIMIT_RETRIES = 2

type LMRequestQuery = Record<string, string | number | boolean | null | undefined>

export type LMAccountType = 'cash' | 'credit' | 'investment' | 'loan' | 'other'
export type LMTransactionStatus = 'reviewed' | 'unreviewed' | 'delete_pending'

export interface LMUser {
  id: number
  account_id: number
  name: string
  email: string
  budget_name: string
  primary_currency: string
  api_key_label: string | null
}

export interface LMPlaidAccount {
  id: number
  name: string
  display_name: string | null
  type: string
  subtype: string
  institution_name: string
  balance: string
  currency: string
  limit: number | null
  status: string
}

export interface LMManualAccount {
  id: number
  name: string
  display_name: string | null
  type: string
  subtype: string | null
  institution_name: string | null
  balance: string
  currency: string
  status: string
}

export interface LMAccount {
  id: number
  name: string
  type: LMAccountType
  balance: string
  currency: string
  institutionName: string | null
  limit: number | null
  isPlaid: boolean
}

export interface LMTransaction {
  id: number
  payee: string
  amount: string
  date: string
  category_id: number | null
  status: LMTransactionStatus
  is_pending: boolean
  manual_account_id: number | null
  plaid_account_id: number | null
}

export interface LMRecurringItem {
  id: number
  description: string | null
  status: 'suggested' | 'reviewed'
  transaction_criteria: {
    start_date: string | null
    end_date: string | null
    granularity: 'day' | 'week' | 'month' | 'year'
    quantity: number
    anchor_date: string
    payee: string | null
    amount: string
    to_base: number
    currency: string
    plaid_account_id: number | null
    manual_account_id: number | null
  }
  overrides?: {
    payee?: string
    notes?: string
    category_id?: number
  } | null
  matches?: {
    request_start_date: string
    request_end_date: string
    expected_occurrence_dates: string[]
    missing_transaction_dates: string[]
    found_transactions: Array<{
      date: string
      transaction_id: number
    }>
  } | null
}

export interface LMCategory {
  id: number
  name: string
  is_income: boolean
  is_group: boolean
  group_id: number | null
  children?: LMCategory[]
}

export interface LMBudgetSummary {
  aligned: boolean
  categories: Array<{
    category_id: number
    totals: {
      other_activity: number
      recurring_activity: number
      budgeted: number | null
      available: number | null
      recurring_remaining: number
      recurring_expected: number
    }
  }>
}

interface LMTransactionsResponse {
  transactions: LMTransaction[]
  has_more: boolean
}

interface LunchMoneyClientOptions {
  baseUrl?: string
}

export class LunchMoneyAPIError extends Error {
  statusCode: number
  details: unknown

  constructor(message: string, statusCode: number, details?: unknown) {
    super(message)
    this.name = 'LunchMoneyAPIError'
    this.statusCode = statusCode
    this.details = details
  }
}

function toQueryString(query: LMRequestQuery): string {
  const params = new URLSearchParams()

  for (const [key, value] of Object.entries(query)) {
    if (value == null) continue
    params.set(key, String(value))
  }

  return params.toString()
}

function tryParseJson(raw: string): unknown {
  if (!raw) return null

  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function getErrorMessage(status: number, data: unknown, fallback: string): string {
  if (typeof data === 'object' && data !== null) {
    const message = 'message' in data && typeof data.message === 'string'
      ? data.message
      : null

    if (message) return message
  }

  return `${fallback} (HTTP ${status})`
}

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export function normalizeLMAccountType(type: string, subtype?: string | null): LMAccountType {
  const value = `${type ?? ''}`.toLowerCase()
  const subtypeValue = `${subtype ?? ''}`.toLowerCase()

  if (value.includes('credit') || subtypeValue.includes('credit')) return 'credit'
  if (value.includes('loan') || value.includes('mortgage') || subtypeValue.includes('loan')) return 'loan'
  if (
    value.includes('investment')
    || value.includes('brokerage')
    || subtypeValue.includes('investment')
    || subtypeValue.includes('brokerage')
  ) {
    return 'investment'
  }
  if (
    value.includes('cash')
    || value.includes('depository')
    || value.includes('checking')
    || value.includes('savings')
    || subtypeValue.includes('checking')
    || subtypeValue.includes('savings')
  ) {
    return 'cash'
  }

  return 'other'
}

export function decimalToCents(value: string | number): number {
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric)) return 0
  return Math.round(numeric * 100)
}

function chooseAccountName(account: { display_name: string | null, name: string }) {
  if (account.display_name && account.display_name.trim().length > 0) {
    return account.display_name.trim()
  }

  return account.name
}

export class LunchMoneyClient {
  private readonly apiKey: string
  private readonly baseUrl: string

  constructor(apiKey: string, options: LunchMoneyClientOptions = {}) {
    const trimmed = apiKey.trim()
    if (!trimmed) {
      throw new Error('Lunch Money API key is required')
    }

    this.apiKey = trimmed
    this.baseUrl = (options.baseUrl ?? LM_API_BASE).replace(/\/$/, '')
  }

  private async request<T>(
    path: string,
    init: RequestInit & {
      query?: LMRequestQuery
      rateLimitRetries?: number
    } = {},
  ): Promise<T> {
    const { query, rateLimitRetries = DEFAULT_RATE_LIMIT_RETRIES, ...requestInit } = init

    const queryString = query ? toQueryString(query) : ''
    const url = `${this.baseUrl}${path}${queryString ? `?${queryString}` : ''}`

    for (let attempt = 0; attempt <= rateLimitRetries; attempt++) {
      const response = await fetch(url, {
        ...requestInit,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          Accept: 'application/json',
          ...(requestInit.body ? { 'Content-Type': 'application/json' } : {}),
          ...(requestInit.headers ?? {}),
        },
      })

      if (response.status === 429 && attempt < rateLimitRetries) {
        const retryAfterRaw = response.headers.get('retry-after')
        const retryAfterSeconds = retryAfterRaw ? Number(retryAfterRaw) : Number.NaN
        const retryAfterMs = Number.isFinite(retryAfterSeconds) ? Math.max(1, retryAfterSeconds) * 1000 : 1500
        await wait(retryAfterMs)
        continue
      }

      if (response.status === 202 || response.status === 204) {
        return undefined as T
      }

      const raw = await response.text()
      const data = tryParseJson(raw)

      if (!response.ok) {
        throw new LunchMoneyAPIError(
          getErrorMessage(response.status, data, 'Lunch Money API request failed'),
          response.status,
          data ?? raw,
        )
      }

      return data as T
    }

    throw new LunchMoneyAPIError('Lunch Money API rate limit exceeded', 429)
  }

  async getUser(): Promise<LMUser> {
    return this.request<LMUser>('/me')
  }

  async getPlaidAccounts(): Promise<LMPlaidAccount[]> {
    const response = await this.request<{ plaid_accounts?: LMPlaidAccount[] }>('/plaid_accounts')
    return response.plaid_accounts ?? []
  }

  async getManualAccounts(): Promise<LMManualAccount[]> {
    const response = await this.request<{ manual_accounts?: LMManualAccount[] }>('/manual_accounts')
    return response.manual_accounts ?? []
  }

  async getAllAccounts(): Promise<LMAccount[]> {
    const [plaidAccounts, manualAccounts] = await Promise.all([
      this.getPlaidAccounts(),
      this.getManualAccounts(),
    ])

    const normalizedPlaid: LMAccount[] = plaidAccounts
      .filter(account => account.status !== 'closed' && account.status !== 'inactive')
      .map(account => ({
        id: account.id,
        name: chooseAccountName(account),
        type: normalizeLMAccountType(account.type, account.subtype),
        balance: account.balance,
        currency: account.currency,
        institutionName: account.institution_name,
        limit: account.limit,
        isPlaid: true,
      }))

    const normalizedManual: LMAccount[] = manualAccounts
      .filter(account => account.status !== 'closed')
      .map(account => ({
        id: account.id,
        name: chooseAccountName(account),
        type: normalizeLMAccountType(account.type, account.subtype),
        balance: account.balance,
        currency: account.currency,
        institutionName: account.institution_name,
        limit: null,
        isPlaid: false,
      }))

    return [...normalizedPlaid, ...normalizedManual]
  }

  async getTransactions(params: {
    startDate?: string
    endDate?: string
    status?: LMTransactionStatus
    isPending?: boolean
    includePending?: boolean
    categoryId?: number
    limit?: number
  }): Promise<LMTransaction[]> {
    const limit = Math.max(1, Math.min(params.limit ?? 1000, 2000))
    const transactions: LMTransaction[] = []

    let offset = 0
    let hasMore = true

    while (hasMore) {
      const response = await this.request<LMTransactionsResponse>('/transactions', {
        query: {
          start_date: params.startDate,
          end_date: params.endDate,
          status: params.status,
          is_pending: params.isPending,
          include_pending: params.includePending,
          category_id: params.categoryId,
          limit,
          offset,
        },
      })

      transactions.push(...(response.transactions ?? []))
      hasMore = Boolean(response.has_more)
      offset += limit

      if (offset > 10000) {
        break
      }
    }

    return transactions
  }

  async getRecurringItems(params: {
    startDate?: string
    endDate?: string
    includeSuggested?: boolean
  } = {}): Promise<LMRecurringItem[]> {
    const response = await this.request<{ recurring_items?: LMRecurringItem[] }>('/recurring_items', {
      query: {
        start_date: params.startDate,
        end_date: params.endDate,
        include_suggested: params.includeSuggested,
      },
    })

    return response.recurring_items ?? []
  }

  async getCategories(): Promise<LMCategory[]> {
    const response = await this.request<{ categories?: LMCategory[] }>('/categories', {
      query: {
        format: 'flattened',
      },
    })

    return response.categories ?? []
  }

  async getBudgetSummary(startDate: string, endDate: string): Promise<LMBudgetSummary> {
    return this.request<LMBudgetSummary>('/summary', {
      query: {
        start_date: startDate,
        end_date: endDate,
      },
    })
  }

  async triggerPlaidSync(): Promise<void> {
    await this.request<void>('/plaid_accounts/fetch', { method: 'POST' })
  }
}
