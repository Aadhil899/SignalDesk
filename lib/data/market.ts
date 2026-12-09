import 'server-only'
import { z } from 'zod'
import type { PricePoint } from '@/lib/analytics/indicators'
import { CACHE_TTL_MS, REQUEST_TIMEOUT_MS } from '@/lib/config'
import { TtlCache } from '@/lib/server/cache'
import { toYahooSymbol } from '@/lib/universe'

export interface DailySeries {
  symbol: string
  currency: string
  points: PricePoint[]
  lastPrice: number
  marketTime: string
  fiftyTwoWeekHigh: number
  fiftyTwoWeekLow: number
  fetchedAt: string
  sourceUrl: string
}

export class MarketDataError extends Error {}

const chartSchema = z.object({
  chart: z.object({
    result: z
      .array(
        z.object({
          meta: z.object({
            currency: z.string(),
            symbol: z.string(),
            regularMarketPrice: z.number(),
            regularMarketTime: z.number(),
            exchangeTimezoneName: z.string().default('Asia/Kolkata'),
            fiftyTwoWeekHigh: z.number().optional(),
            fiftyTwoWeekLow: z.number().optional(),
          }),
          timestamp: z.array(z.number()),
          indicators: z.object({
            quote: z.array(z.object({ close: z.array(z.number().nullable()) })).min(1),
          }),
        }),
      )
      .min(1),
  }),
})

const cache = new TtlCache<DailySeries>(CACHE_TTL_MS.marketData)

function toExchangeDate(epochSeconds: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(epochSeconds * 1000),
  )
}

async function loadSeries(symbol: string): Promise<DailySeries> {
  const yahooSymbol = toYahooSymbol(symbol)
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=1y&interval=1d`

  let response: Response
  try {
    response = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (research-desk)' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch {
    throw new MarketDataError(`Market data for ${symbol} is unreachable right now.`)
  }
  if (!response.ok) throw new MarketDataError(`Market data provider returned ${response.status} for ${symbol}.`)

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new MarketDataError(`Market data for ${symbol} was not valid JSON.`)
  }
  const parsed = chartSchema.safeParse(payload)
  if (!parsed.success) throw new MarketDataError(`Market data for ${symbol} had an unexpected format.`)

  const [result] = parsed.data.chart.result
  const { meta } = result
  const closes = result.indicators.quote[0].close
  const points: PricePoint[] = []
  result.timestamp.forEach((ts, i) => {
    const close = closes[i]
    if (close !== null && close !== undefined && close > 0) {
      points.push({ date: toExchangeDate(ts, meta.exchangeTimezoneName), close })
    }
  })
  if (points.length < 60) throw new MarketDataError(`Not enough price history for ${symbol}.`)

  return {
    symbol: meta.symbol,
    currency: meta.currency,
    points,
    lastPrice: meta.regularMarketPrice,
    marketTime: new Date(meta.regularMarketTime * 1000).toISOString(),
    fiftyTwoWeekHigh: meta.fiftyTwoWeekHigh ?? Math.max(...points.map((p) => p.close)),
    fiftyTwoWeekLow: meta.fiftyTwoWeekLow ?? Math.min(...points.map((p) => p.close)),
    fetchedAt: new Date().toISOString(),
    sourceUrl: `https://finance.yahoo.com/quote/${encodeURIComponent(yahooSymbol)}`,
  }
}

/** One year of daily closes, cached briefly; `fetchedAt` reveals data age. */
export function getDailySeries(symbol: string): Promise<DailySeries> {
  return cache.getOrLoad(symbol, () => loadSeries(symbol))
}
