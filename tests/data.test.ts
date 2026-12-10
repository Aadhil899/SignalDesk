import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const rss = `<rss><channel><item><title>Wipro bags order - Mint</title><link>https://example.com/1</link><pubDate>Tue, 08 Dec 2026 09:00:00 GMT</pubDate><source>Mint</source></item></channel></rss>`
const officialRss = `<rss><channel>
<item><title>TCS publishes annual filing - SEBI</title><link>https://news.google.com/articles/1</link><source url="https://www.sebi.gov.in">SEBI</source></item>
<item><title>TCS claims fake regulator release - Unknown</title><link>https://news.google.com/articles/2</link><source url="https://sebi.gov.in.attacker.example">Unknown</source></item>
</channel></rss>`

function chartPayload(overrides: { points?: number } = {}) {
  const n = overrides.points ?? 120
  const start = Date.UTC(2026, 0, 1) / 1000
  return {
    chart: {
      result: [
        {
          meta: {
            currency: 'INR',
            symbol: 'TCS.NS',
            regularMarketPrice: 3500,
            regularMarketTime: start + n * 86_400,
            fiftyTwoWeekHigh: 3800,
          },
          timestamp: Array.from({ length: n }, (_, i) => start + i * 86_400),
          indicators: { quote: [{ close: Array.from({ length: n }, (_, i) => (i === 3 ? null : 3000 + i)) }] },
        },
      ],
    },
  }
}

describe('market data', () => {
  beforeEach(() => vi.resetModules())
  afterEach(() => vi.unstubAllGlobals())

  async function load(fetchImpl: typeof fetch) {
    vi.stubGlobal('fetch', fetchImpl)
    return import('@/lib/data/market')
  }

  it('parses a Yahoo chart response, skipping null closes', async () => {
    const { getDailySeries } = await load(async () => Response.json(chartPayload()))
    const series = await getDailySeries('TCS')
    expect(series.points).toHaveLength(119)
    expect(series.lastPrice).toBe(3500)
    expect(series.fiftyTwoWeekHigh).toBe(3800)
    expect(series.fiftyTwoWeekLow).toBe(3000) // derived from closes when the provider omits it
    expect(series.sourceUrl).toContain('TCS.NS')
  })

  it('wraps network failures, HTTP errors, non-JSON and bad shapes in MarketDataError', async () => {
    const cases: [string, () => Promise<Response>, RegExp][] = [
      ['A', async () => Promise.reject(new Error('socket hang up')), /unreachable/],
      ['B', async () => new Response('nope', { status: 429 }), /returned 429/],
      ['C', async () => new Response('<html>blocked</html>', { status: 200 }), /not valid JSON/],
      ['D', async () => Response.json({ chart: { result: [] } }), /unexpected format/],
      ['E', async () => Response.json(chartPayload({ points: 10 })), /Not enough price history/],
    ]
    for (const [symbol, impl, message] of cases) {
      const { getDailySeries, MarketDataError } = await load(impl)
      const error = await getDailySeries(symbol).catch((e: unknown) => e)
      expect(error, symbol).toBeInstanceOf(MarketDataError)
      expect((error as Error).message).toMatch(message)
    }
  })
})

describe('news search', () => {
  beforeEach(() => vi.resetModules())
  afterEach(() => vi.unstubAllGlobals())

  it('fetches and parses the RSS feed', async () => {
    const fetchMock = vi.fn(async (_url: string | URL) => new Response(rss))
    vi.stubGlobal('fetch', fetchMock)
    const { searchNews } = await import('@/lib/data/news')
    const items = await searchNews('"Wipro" stock')
    expect(items).toEqual([expect.objectContaining({ title: 'Wipro bags order', publisher: 'Mint' })])
    expect(String(fetchMock.mock.calls[0][0])).toContain('when%3A14d')
  })

  it('throws when the provider fails so the pipeline can warn', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 503 })),
    )
    const { searchNews } = await import('@/lib/data/news')
    await expect(searchNews('anything')).rejects.toThrow(/503/)
  })

  it('keeps only results whose RSS publisher metadata points to an official host', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(officialRss)),
    )
    const { searchOfficialReleases } = await import('@/lib/data/news')
    const results = await searchOfficialReleases('Tata Consultancy Services', 'TCS')
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({
      publisher: 'Securities and Exchange Board of India (official website)',
      publisherUrl: 'https://www.sebi.gov.in/',
      officialSource: true,
    })
  })
})
