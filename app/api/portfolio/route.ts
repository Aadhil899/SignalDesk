import { alignMany } from '@/lib/analytics/indicators'
import { FORECAST, RATE_LIMITS } from '@/lib/config'
import { getDailySeries, MarketDataError } from '@/lib/data/market'
import { buildPortfolio, RiskViolationError } from '@/lib/portfolio/risk'
import { createRateLimiter } from '@/lib/security/rate-limit'
import { isSigningEnabled, verifyForecast } from '@/lib/server/forecast-token'
import { jsonError, readJsonBody, withRateLimit } from '@/lib/server/http'
import type { PortfolioResult } from '@/lib/types'
import { findCompany } from '@/lib/universe'
import { portfolioRequestSchema } from '@/lib/validation'

export const runtime = 'nodejs'

const MAX_BODY_BYTES = 8_000
const checkRateLimit = createRateLimiter(RATE_LIMITS.portfolio)

export const POST = withRateLimit(checkRateLimit, 'Too many requests.', async (request) => {
  const read = await readJsonBody(request, MAX_BODY_BYTES)
  if (!read.ok) return read.response

  const parsed = portfolioRequestSchema.safeParse(read.body)
  if (!parsed.success) return jsonError('Invalid portfolio request.', 400)

  const { candidates } = parsed.data
  // When FORECAST_SIGNING_SECRET is set, only probabilities issued by /api/research are accepted.
  if (isSigningEnabled() && !candidates.every((c) => verifyForecast(c.symbol, c.probabilityOutperform, c.token))) {
    return jsonError('A forecast could not be verified. Please research those companies again.', 400)
  }

  try {
    // Prices are re-fetched server-side; the client only supplies symbols and forecasts.
    const [benchmark, ...series] = await Promise.all([
      getDailySeries(FORECAST.benchmarkSymbol),
      ...candidates.map((c) => getDailySeries(c.symbol)),
    ])
    const aligned = alignMany([benchmark.points, ...series.map((s) => s.points)])
    const [benchmarkCloses, ...assetCloses] = aligned.closes

    const assets = candidates.map((candidate, i) => {
      const company = findCompany(candidate.symbol)
      if (!company) throw new Error('Unknown symbol')
      return { ...company, probabilityOutperform: candidate.probabilityOutperform, price: series[i].lastPrice, closes: assetCloses[i] }
    })

    const result: PortfolioResult = {
      ...buildPortfolio(assets, benchmarkCloses),
      pricesAsOf: series.map((s) => s.marketTime).sort()[0] ?? benchmark.marketTime,
    }
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    if (error instanceof RiskViolationError) return jsonError(error.message, 422)
    if (error instanceof MarketDataError) return jsonError(error.message, 502)
    console.error('[portfolio] failed', error instanceof Error ? error.message : error)
    return jsonError('Could not build the paper portfolio. Please try again.', 500)
  }
})
