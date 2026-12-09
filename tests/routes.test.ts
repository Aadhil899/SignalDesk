import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResearchReport, ResearchStreamEvent } from '@/lib/types'
import { jsonRequest, makeSeries } from './helpers/fixtures'

const mocks = vi.hoisted(() => ({ runResearch: vi.fn(), getDailySeries: vi.fn() }))

vi.mock('@/lib/research/pipeline', () => ({ runResearch: mocks.runResearch }))
vi.mock('@/lib/data/market', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getDailySeries: mocks.getDailySeries,
}))

import { POST as portfolioPost } from '@/app/api/portfolio/route'
import { POST as researchPost } from '@/app/api/research/route'
import { MarketDataError } from '@/lib/data/market'
import { signForecast } from '@/lib/server/forecast-token'

let ipCounter = 0
/** Each test uses its own client IP so the in-memory rate limiter never leaks between tests. */
const freshIp = () => ({ 'x-real-ip': `10.0.0.${++ipCounter}` })

const fakeReport = {
  company: { symbol: 'TCS', name: 'Tata Consultancy Services', sector: 'IT' },
  forecast: { probabilityOutperform: 0.62 },
} as ResearchReport

async function readEvents(response: Response): Promise<ResearchStreamEvent[]> {
  const text = await response.text()
  return text
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as ResearchStreamEvent)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.runResearch.mockImplementation(async (_input: unknown, onStage: (s: string) => void) => {
    onStage('gather')
    onStage('judge')
    return fakeReport
  })
  mocks.getDailySeries.mockImplementation(async (symbol: string) => makeSeries(symbol, symbol === '^NSEI' ? 24000 : 1500))
})

describe('POST /api/research', () => {
  const url = 'http://localhost/api/research'

  it('streams NDJSON stage events followed by one result', async () => {
    const response = await researchPost(jsonRequest(url, { symbol: 'TCS' }, freshIp()))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/application\/x-ndjson/)
    expect(response.headers.get('cache-control')).toBe('no-store')

    const events = await readEvents(response)
    expect(events.map((e) => e.type)).toEqual(['stage', 'stage', 'result'])
    expect(events[0]).toEqual({ type: 'stage', stage: 'gather' })
    const last = events.at(-1)
    expect(last?.type === 'result' && last.report.company.symbol).toBe('TCS')
  })

  it('attaches a forecast token when a signing secret is configured', async () => {
    vi.stubEnv('FORECAST_SIGNING_SECRET', 'test-secret')
    const events = await readEvents(await researchPost(jsonRequest(url, { symbol: 'TCS' }, freshIp())))
    const last = events.at(-1)
    expect(last?.type === 'result' && last.report.forecastToken).toMatch(/^\d+\.[0-9a-f]{64}$/)
  })

  it('emits an error event with the market-data message when prices fail', async () => {
    mocks.runResearch.mockRejectedValue(new MarketDataError('Market data for TCS is unreachable right now.'))
    const events = await readEvents(await researchPost(jsonRequest(url, { symbol: 'TCS' }, freshIp())))
    expect(events).toEqual([{ type: 'error', message: 'Market data for TCS is unreachable right now.' }])
  })

  it('hides internal errors behind a generic message', async () => {
    mocks.runResearch.mockRejectedValue(new Error('API key sk-secret rejected'))
    const [event] = await readEvents(await researchPost(jsonRequest(url, { symbol: 'TCS' }, freshIp())))
    expect(event.type === 'error' && event.message).not.toMatch(/sk-secret/)
  })

  it('returns 400 for invalid JSON, unknown symbols and unknown fields', async () => {
    for (const body of ['{not json', { symbol: 'NOTREAL' }, { symbol: 'TCS', extra: true }, {}]) {
      const response = await researchPost(jsonRequest(url, body, freshIp()))
      expect(response.status, JSON.stringify(body)).toBe(400)
      expect(await response.json()).toEqual({ error: expect.any(String) })
    }
    expect(mocks.runResearch).not.toHaveBeenCalled()
  })

  it('returns 413 when the body is too large, by actual size or declared Content-Length', async () => {
    const big = { symbol: 'TCS', document: { name: 'x', text: 'a'.repeat(70_000) } }
    expect((await researchPost(jsonRequest(url, big, freshIp()))).status).toBe(413)

    const declared = jsonRequest(url, { symbol: 'TCS' }, { ...freshIp(), 'content-length': '999999' })
    expect((await researchPost(declared)).status).toBe(413)
  })

  it('counts bytes, not characters, against the limit', async () => {
    // 30,000 three-byte characters is 90,000 bytes but only 30,000 characters.
    const multibyte = { symbol: 'TCS', document: { name: 'x', text: '₹'.repeat(30_000) } }
    expect((await researchPost(jsonRequest(url, multibyte, freshIp()))).status).toBe(413)
  })

  it('returns 429 with Retry-After after the limit is reached', async () => {
    const headers = freshIp()
    const statuses: number[] = []
    let last: Response | undefined
    for (let i = 0; i < 7; i++) {
      last = await researchPost(jsonRequest(url, { symbol: 'TCS' }, headers))
      statuses.push(last.status)
      if (last.status === 200) await last.text()
    }
    expect(statuses.slice(0, 6)).toEqual([200, 200, 200, 200, 200, 200])
    expect(statuses[6]).toBe(429)
    expect(Number(last?.headers.get('retry-after'))).toBeGreaterThan(0)
  })
})

describe('POST /api/portfolio', () => {
  const url = 'http://localhost/api/portfolio'
  const candidates = [
    { symbol: 'TCS', probabilityOutperform: 0.65 },
    { symbol: 'HDFCBANK', probabilityOutperform: 0.7 },
  ]

  it('builds a portfolio from server-side prices', async () => {
    const response = await portfolioPost(jsonRequest(url, { candidates }, freshIp()))
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.holdings.map((h: { symbol: string }) => h.symbol).sort()).toEqual(['HDFCBANK', 'TCS'])
    expect(body.stressTests[0]).toHaveProperty('impactFraction')
    expect(body).toHaveProperty('pricesAsOf')
  })

  it('returns 400 for empty, duplicate, out-of-range or unknown candidates', async () => {
    const bad = [
      { candidates: [] },
      { candidates: [candidates[0], candidates[0]] },
      { candidates: [{ symbol: 'TCS', probabilityOutperform: 1.5 }] },
      { candidates: [{ symbol: 'FAKE', probabilityOutperform: 0.5 }] },
      '{oops',
    ]
    for (const body of bad) {
      expect((await portfolioPost(jsonRequest(url, body, freshIp()))).status, JSON.stringify(body)).toBe(400)
    }
  })

  it('returns 413 for an oversized body, including a declared Content-Length', async () => {
    const big = { candidates, padding: 'x'.repeat(10_000) }
    expect((await portfolioPost(jsonRequest(url, big, freshIp()))).status).toBe(413)
    expect((await portfolioPost(jsonRequest(url, { candidates }, { ...freshIp(), 'content-length': '50000' }))).status).toBe(413)
  })

  it('returns 429 after 30 requests in a window', async () => {
    const headers = freshIp()
    for (let i = 0; i < 30; i++) expect((await portfolioPost(jsonRequest(url, { candidates }, headers))).status).toBe(200)
    const limited = await portfolioPost(jsonRequest(url, { candidates }, headers))
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBeTruthy()
  })

  it('maps market-data failures to 502 and unexpected failures to 500', async () => {
    mocks.getDailySeries.mockRejectedValueOnce(new MarketDataError('Market data provider returned 500 for TCS.'))
    const upstream = await portfolioPost(jsonRequest(url, { candidates }, freshIp()))
    expect(upstream.status).toBe(502)

    mocks.getDailySeries.mockRejectedValueOnce(new Error('kaboom'))
    const unexpected = await portfolioPost(jsonRequest(url, { candidates }, freshIp()))
    expect(unexpected.status).toBe(500)
    expect((await unexpected.json()).error).not.toMatch(/kaboom/)
  })

  describe('with forecast signing enabled', () => {
    beforeEach(() => vi.stubEnv('FORECAST_SIGNING_SECRET', 'test-secret'))

    it('rejects a probability the server never issued', async () => {
      const forged = candidates.map((c) => ({ ...c, token: 'nope' }))
      const response = await portfolioPost(jsonRequest(url, { candidates: forged }, freshIp()))
      expect(response.status).toBe(400)
      expect(mocks.getDailySeries).not.toHaveBeenCalled()
    })

    it('rejects a valid token reused with a different probability', async () => {
      const token = signForecast('TCS', 0.4)
      const response = await portfolioPost(
        jsonRequest(url, { candidates: [{ symbol: 'TCS', probabilityOutperform: 0.75, token }] }, freshIp()),
      )
      expect(response.status).toBe(400)
    })

    it('accepts signed forecasts', async () => {
      const signed = candidates.map((c) => ({ ...c, token: signForecast(c.symbol, c.probabilityOutperform) }))
      const response = await portfolioPost(jsonRequest(url, { candidates: signed }, freshIp()))
      expect(response.status).toBe(200)
    })
  })
})
