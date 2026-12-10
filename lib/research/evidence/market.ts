import { alignSeries, annualizedVolatility, maxDrawdown, outperformanceRate, pctReturn, type PricePoint } from '@/lib/analytics/indicators'
import { FORECAST } from '@/lib/config'
import type { SourceRegistry } from '@/lib/research/evidence/registry'
import type { MarketSnapshot } from '@/lib/types'

const pct = (value: number) => `${value >= 0 ? '+' : ''}${(value * 100).toFixed(2)}%`
const inr = (value: number) => `₹${value.toFixed(2)}`

export interface MarketInput {
  symbol: string
  name: string
  stock: {
    points: PricePoint[]
    lastPrice: number
    currency: string
    marketTime: string
    fetchedAt: string
    fiftyTwoWeekHigh: number
    fiftyTwoWeekLow: number
    sourceUrl: string
  }
  benchmark: { points: PricePoint[] }
}

/**
 * Turns raw price history into a single citable passage. Every number agents
 * can quote about price action originates here, computed — never generated.
 */
export function addMarketSource(registry: SourceRegistry, input: MarketInput): MarketSnapshot {
  const aligned = alignSeries(input.stock.points, input.benchmark.points)
  const closes = input.stock.points.map((p) => p.close)
  const window = FORECAST.horizonTradingDays
  const baseRate = outperformanceRate(aligned.a, aligned.b, window)
  if (!Number.isFinite(baseRate)) {
    throw new Error(`Not enough overlapping price history to calculate the ${window}-session outperformance prior for ${input.symbol}.`)
  }

  const snapshot: MarketSnapshot = {
    symbol: input.symbol,
    price: input.stock.lastPrice,
    currency: input.stock.currency,
    asOf: input.stock.marketTime,
    fetchedAt: input.stock.fetchedAt,
    return1m: pctReturn(closes, 21),
    return3m: pctReturn(closes, 63),
    benchmarkReturn1m: pctReturn(aligned.b, 21),
    baseRateOutperform: baseRate,
    annualizedVolatility: annualizedVolatility(closes),
    maxDrawdown1y: maxDrawdown(closes),
    fiftyTwoWeekHigh: input.stock.fiftyTwoWeekHigh,
    fiftyTwoWeekLow: input.stock.fiftyTwoWeekLow,
  }
  const fromHigh = snapshot.price / snapshot.fiftyTwoWeekHigh - 1
  const asOfDate = input.stock.points.at(-1)?.date ?? snapshot.asOf.slice(0, 10)

  const passage = [
    `As of ${asOfDate}, ${input.symbol} last traded at ${inr(snapshot.price)}.`,
    `1-month return: ${pct(snapshot.return1m)}. 3-month return: ${pct(snapshot.return3m)}.`,
    `${FORECAST.benchmarkName} 1-month return: ${pct(snapshot.benchmarkReturn1m)}.`,
    `Annualized volatility over 1 year: ${(snapshot.annualizedVolatility * 100).toFixed(1)}%.`,
    `Maximum drawdown over 1 year: ${(snapshot.maxDrawdown1y * 100).toFixed(1)}%.`,
    `52-week range: ${inr(snapshot.fiftyTwoWeekLow)} to ${inr(snapshot.fiftyTwoWeekHigh)}; price is ${(Math.abs(fromHigh) * 100).toFixed(1)}% below the 52-week high.`,
    `Base rate: ${input.symbol} beat the ${FORECAST.benchmarkName} in ${(baseRate * 100).toFixed(0)}% of rolling ${window}-session windows over the past year.`,
  ].join(' ')

  registry.add({
    kind: 'market-data',
    title: `${input.name} — computed price statistics`,
    publisher: 'Yahoo Finance (computed by desk)',
    url: input.stock.sourceUrl,
    publishedAt: snapshot.asOf,
    retrievedAt: snapshot.fetchedAt,
    passage,
    trust: 'computed-from-market-data',
  })
  return snapshot
}
