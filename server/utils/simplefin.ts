export interface SimpleFinOrg {
  domain: string
  name?: string
}

export interface SimpleFinTransaction {
  id: string
  posted: number
  amount: string
  description: string
  pending: boolean
  payee?: string
  memo?: string
}

export interface SimpleFinAccount {
  org: SimpleFinOrg
  id: string
  name: string
  currency: string
  balance: string
  'available-balance'?: string
  'balance-date': number
  transactions: SimpleFinTransaction[]
}

export interface SimpleFinResponse {
  accounts: SimpleFinAccount[]
  errors?: string[]
}

const MAX_ACCOUNTS_RANGE_MS = 90 * 24 * 60 * 60 * 1000

export class SimpleFinClient {
  private readonly baseUrl: string
  private readonly credentials: string // base64-encoded "user:pass"

  constructor(accessUrl: string) {
    const parsed = new URL(accessUrl)

    const user = parsed.username
    const pass = parsed.password

    if (!user || !pass) {
      throw new Error('SimpleFIN Access URL must contain credentials (user:pass@host).')
    }

    // Rebuild the base URL without credentials
    parsed.username = ''
    parsed.password = ''
    this.baseUrl = parsed.toString().replace(/\/$/, '')

    this.credentials = Buffer.from(`${user}:${pass}`).toString('base64')
  }

  /**
   * Claims a SimpleFIN Setup Token and returns the Access URL.
   * The setup token is a base64-encoded claim URL.
   */
  static async claimToken(setupToken: string): Promise<string> {
    let claimUrl: string
    try {
      claimUrl = Buffer.from(setupToken, 'base64').toString('utf8').trim()
    }
    catch {
      throw new Error('Failed to decode SimpleFIN setup token: invalid base64.')
    }

    if (!claimUrl.startsWith('http')) {
      throw new Error(`Decoded setup token does not look like a URL: "${claimUrl}"`)
    }

    // Build headers — include basic auth if credentials are embedded in the claim URL
    const claimParsed = new URL(claimUrl)
    const headers: Record<string, string> = {}
    if (claimParsed.username && claimParsed.password) {
      const encoded = Buffer.from(
        `${claimParsed.username}:${claimParsed.password}`,
      ).toString('base64')
      headers['Authorization'] = `Basic ${encoded}`
    }

    let response: Response
    try {
      response = await fetch(claimUrl, { method: 'POST', headers })
    }
    catch (err) {
      throw new Error(`Network error while claiming SimpleFIN token: ${String(err)}`)
    }

    if (response.status === 403) {
      throw new Error(
        'SimpleFIN setup token has already been claimed (HTTP 403). ' +
          'Generate a new token from your SimpleFIN Bridge.',
      )
    }

    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new Error(
        `Unexpected response claiming SimpleFIN token: HTTP ${response.status}. ${body}`.trim(),
      )
    }

    const accessUrl = (await response.text()).trim()
    if (!accessUrl.startsWith('http')) {
      throw new Error(`SimpleFIN claim response does not look like an Access URL: "${accessUrl}"`)
    }

    return accessUrl
  }

  /**
   * Fetches accounts (and their transactions) from the SimpleFIN Bridge.
   * The date window is clamped to at most 90 days to satisfy Bridge constraints.
   */
  async fetchAccounts(startDate?: Date, endDate?: Date): Promise<SimpleFinResponse> {
    const url = new URL(`${this.baseUrl}/accounts`)
    const range = this.normalizeRange(startDate, endDate)

    url.searchParams.set('start-date', String(Math.floor(range.startDate.getTime() / 1000)))
    url.searchParams.set('end-date', String(Math.floor(range.endDate.getTime() / 1000)))
    url.searchParams.set('pending', '1')

    let response: Response
    try {
      response = await fetch(url.toString(), {
        headers: {
          Authorization: `Basic ${this.credentials}`,
        },
      })
    }
    catch (err) {
      throw new Error(`Network error fetching SimpleFIN accounts: ${String(err)}`)
    }

    if (response.status === 401) {
      throw new Error(
        'SimpleFIN Access URL credentials are invalid or expired (HTTP 401). ' +
          'Re-claim a new token from your SimpleFIN Bridge.',
      )
    }

    if (response.status === 403) {
      throw new Error(
        'SimpleFIN request was rate limited or forbidden (HTTP 403). ' +
          'Wait before retrying.',
      )
    }

    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new Error(
        `Unexpected response from SimpleFIN accounts endpoint: HTTP ${response.status}. ${body}`.trim(),
      )
    }

    let data: SimpleFinResponse
    try {
      data = (await response.json()) as SimpleFinResponse
    }
    catch {
      throw new Error('Failed to parse SimpleFIN accounts response as JSON.')
    }

    if (Array.isArray(data.errors) && data.errors.length > 0) {
      console.warn('[simplefin] Bridge warnings:', data.errors.join(' | '))
    }

    return data
  }

  private normalizeRange(startDate?: Date, endDate?: Date) {
    const safeEnd = endDate ? new Date(endDate) : new Date()
    if (Number.isNaN(safeEnd.getTime())) {
      throw new Error('Invalid endDate passed to SimpleFIN client.')
    }

    const requestedStart = startDate ? new Date(startDate) : new Date(safeEnd.getTime() - MAX_ACCOUNTS_RANGE_MS)
    if (Number.isNaN(requestedStart.getTime())) {
      throw new Error('Invalid startDate passed to SimpleFIN client.')
    }

    const endMs = safeEnd.getTime()
    const maxWindowStartMs = endMs - MAX_ACCOUNTS_RANGE_MS
    const normalizedStartMs = Math.max(Math.min(requestedStart.getTime(), endMs), maxWindowStartMs)

    return {
      startDate: new Date(normalizedStartMs),
      endDate: safeEnd,
    }
  }
}
