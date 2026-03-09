import { SimpleFinClient } from '../../../server/utils/simplefin'

describe('SimpleFinClient.fetchAccounts', () => {
  it('clamps requests to a maximum 90-day range and sets end-date', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-09T12:00:00.000Z'))

    try {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ accounts: [] }),
      })
      vi.stubGlobal('fetch', fetchMock)

      const client = new SimpleFinClient('https://user:pass@bridge.example')
      await client.fetchAccounts(new Date('2025-01-01T00:00:00.000Z'))

      const requestedUrl = new URL(fetchMock.mock.calls[0][0] as string)
      const start = Number(requestedUrl.searchParams.get('start-date'))
      const end = Number(requestedUrl.searchParams.get('end-date'))
      const pending = requestedUrl.searchParams.get('pending')

      expect(end).toBe(Math.floor(new Date('2026-03-09T12:00:00.000Z').getTime() / 1000))
      expect(end - start).toBe(90 * 24 * 60 * 60)
      expect(pending).toBe('1')
    }
    finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })
})
