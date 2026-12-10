import { annualizedVolatility, beta, maxDrawdown, returnCorrelation, worstWindowReturn } from '@/lib/analytics/indicators'
import { FORECAST, RATE_HIKE_SECTOR_SENSITIVITY, RISK_LIMITS } from '@/lib/config'
import type { CorrelationWarning, Holding, PortfolioResult, RiskCheck, StressResult } from '@/lib/types'

export interface AssetInput {
  symbol: string
  name: string
  sector: string
  probabilityOutperform: number
  price: number
  /** Closes aligned to the same dates as every other asset and the benchmark. */
  closes: number[]
}

export type RiskLimits = typeof RISK_LIMITS

const MIN_VOL = 0.05
const DRAWDOWN_TARGET_BUFFER = 0.95
const MAX_DRAWDOWN_ITERATIONS = 12
const pctLabel = (v: number) => `${(v * 100).toFixed(1)}%`

/** Value path of a constant-weight portfolio (remaining weight held as cash). */
export function portfolioPath(weights: readonly number[], closes: readonly number[][]): number[] {
  const length = closes[0]?.length ?? 0
  const cash = 1 - weights.reduce((s, w) => s + w, 0)
  const path: number[] = []
  for (let t = 0; t < length; t++) {
    let value = cash
    weights.forEach((w, i) => {
      value += w * (closes[i][t] / closes[i][0])
    })
    path.push(value)
  }
  return path
}

export interface Violation {
  rule: string
  detail: string
}

/**
 * Independent post-trade check. The allocator should never produce a
 * violation; if it does, the portfolio is rejected rather than returned.
 */
export function validatePortfolio(
  positions: readonly { symbol: string; sector: string; weight: number }[],
  cashWeight: number,
  historicalDrawdown: number,
  limits: RiskLimits = RISK_LIMITS,
): Violation[] {
  const violations: Violation[] = []
  const tolerance = 1e-9
  for (const p of positions) {
    if (p.weight < -tolerance) violations.push({ rule: 'No short positions', detail: `${p.symbol} has negative weight.` })
    if (p.weight > limits.maxPositionWeight + tolerance)
      violations.push({
        rule: 'Position limit',
        detail: `${p.symbol} is ${pctLabel(p.weight)} (max ${pctLabel(limits.maxPositionWeight)}).`,
      })
  }
  const sectors = new Map<string, number>()
  for (const p of positions) sectors.set(p.sector, (sectors.get(p.sector) ?? 0) + p.weight)
  for (const [sector, weight] of sectors) {
    if (weight > limits.maxSectorWeight + tolerance)
      violations.push({ rule: 'Sector limit', detail: `${sector} is ${pctLabel(weight)} (max ${pctLabel(limits.maxSectorWeight)}).` })
  }
  if (cashWeight < limits.minCashWeight - tolerance)
    violations.push({ rule: 'Cash buffer', detail: `Cash is ${pctLabel(cashWeight)} (min ${pctLabel(limits.minCashWeight)}).` })
  if (historicalDrawdown > limits.maxDrawdown + tolerance)
    violations.push({
      rule: 'Drawdown limit',
      detail: `Historical drawdown ${pctLabel(historicalDrawdown)} (max ${pctLabel(limits.maxDrawdown)}).`,
    })
  if (positions.length > limits.maxPositions)
    violations.push({ rule: 'Position count', detail: `${positions.length} positions (max ${limits.maxPositions}).` })
  return violations
}

export class RiskViolationError extends Error {
  constructor(readonly violations: Violation[]) {
    super(`Portfolio rejected: ${violations.map((v) => v.detail).join(' ')}`)
  }
}

/** Step 1: only names forecast to beat the index may be held. */
export function selectEligible(assets: readonly AssetInput[]): { eligible: AssetInput[]; excluded: { symbol: string; reason: string }[] } {
  const excluded: { symbol: string; reason: string }[] = []
  const eligible = assets.filter((a) => {
    if (a.probabilityOutperform >= FORECAST.outperformThreshold) return true
    excluded.push({
      symbol: a.symbol,
      reason: `Forecast ${Math.round(a.probabilityOutperform * 100)}% is below the ${Math.round(FORECAST.outperformThreshold * 100)}% needed to hold a position.`,
    })
    return false
  })
  return { eligible, excluded }
}

/** Step 2 (sizing): conviction-over-volatility weights that sum to the investable share. */
export function sizeByConviction(eligible: readonly AssetInput[], limits: RiskLimits = RISK_LIMITS): number[] {
  const investable = 1 - limits.minCashWeight
  const scores = eligible.map((a) => (a.probabilityOutperform - 0.5) / Math.max(annualizedVolatility(a.closes) || MIN_VOL, MIN_VOL))
  const totalScore = scores.reduce((s, v) => s + v, 0)
  return scores.map((s) => (totalScore > 0 ? (s / totalScore) * investable : 0))
}

/** Step 3 (capping): per-position cap, then per-sector cap. Removed weight becomes cash. */
export function applyCaps(
  eligible: readonly AssetInput[],
  weights: readonly number[],
  adjustments: string[],
  limits: RiskLimits = RISK_LIMITS,
): number[] {
  const capped = weights.map((w, i) => {
    if (w <= limits.maxPositionWeight) return w
    adjustments.push(`${eligible[i].symbol} capped at ${pctLabel(limits.maxPositionWeight)} (wanted ${pctLabel(w)}).`)
    return limits.maxPositionWeight
  })

  const sectorTotals = new Map<string, number>()
  eligible.forEach((a, i) => sectorTotals.set(a.sector, (sectorTotals.get(a.sector) ?? 0) + capped[i]))
  for (const [sector, total] of sectorTotals) {
    if (total <= limits.maxSectorWeight) continue
    const factor = limits.maxSectorWeight / total
    eligible.forEach((a, i) => {
      if (a.sector === sector) capped[i] *= factor
    })
    adjustments.push(`${sector} scaled from ${pctLabel(total)} to the ${pctLabel(limits.maxSectorWeight)} sector cap.`)
  }
  return capped
}

/** Step 4: shrink every weight until last year's worst fall is inside the drawdown limit. */
export function scaleForDrawdown(
  weights: readonly number[],
  closes: readonly number[][],
  adjustments: string[],
  limits: RiskLimits = RISK_LIMITS,
): number[] {
  let scaled = [...weights]
  const initialDrawdown = closes.length ? maxDrawdown(portfolioPath(scaled, closes)) : 0
  let drawdown = initialDrawdown
  const target = limits.maxDrawdown * DRAWDOWN_TARGET_BUFFER
  for (let i = 0; i < MAX_DRAWDOWN_ITERATIONS && drawdown > target; i++) {
    const factor = Math.min(0.9, target / drawdown)
    scaled = scaled.map((w) => w * factor)
    drawdown = maxDrawdown(portfolioPath(scaled, closes))
  }
  if (drawdown < initialDrawdown) {
    adjustments.push(
      `Exposure scaled down: last year this mix would have fallen ${pctLabel(initialDrawdown)}, above the ${pctLabel(limits.maxDrawdown)} drawdown limit.`,
    )
  }
  return scaled
}

/** Step 5 (shares): whole shares only; leftover rupees stay in cash. */
export function toHoldings(
  eligible: readonly AssetInput[],
  weights: readonly number[],
  limits: RiskLimits = RISK_LIMITS,
): { holdings: Holding[]; invested: number } {
  const holdings: Holding[] = []
  let invested = 0
  eligible.forEach((a, i) => {
    const shares = Math.floor((weights[i] * limits.startingCapital) / a.price)
    if (shares <= 0) return
    const value = shares * a.price
    invested += value
    holdings.push({
      symbol: a.symbol,
      name: a.name,
      sector: a.sector,
      price: a.price,
      stopLossPrice: Number((a.price * (1 - limits.stopLossFraction)).toFixed(2)),
      shares,
      value,
      weight: value / limits.startingCapital,
      probabilityOutperform: a.probabilityOutperform,
    })
  })
  holdings.sort((x, y) => y.weight - x.weight)
  return { holdings, invested }
}

/**
 * Sizes a long-only paper portfolio from calibrated forecasts:
 * conviction-over-volatility weights → position caps → sector caps →
 * drawdown scaling → whole shares → independent validation.
 * Weight removed by any constraint goes to cash; it is never pushed into other names.
 */
export function buildPortfolio(
  assets: readonly AssetInput[],
  benchmarkCloses: readonly number[],
  limits: RiskLimits = RISK_LIMITS,
): Omit<PortfolioResult, 'pricesAsOf'> {
  const adjustments: string[] = []
  const { eligible, excluded } = selectEligible(assets)

  const closes = eligible.map((a) => a.closes)
  const sized = sizeByConviction(eligible, limits)
  const capped = applyCaps(eligible, sized, adjustments, limits)
  const weights = scaleForDrawdown(capped, closes, adjustments, limits)
  const { holdings, invested } = toHoldings(eligible, weights, limits)
  const cashExplanation =
    holdings.length === 0
      ? excluded.length > 0
        ? `All cash: no researched company met the ${Math.round(FORECAST.outperformThreshold * 100)}% forecast threshold, so the full amount remains uninvested.`
        : 'All cash: no whole-share position could be built within the sizing limits, so the full amount remains uninvested.'
      : `Cash includes the required ${pctLabel(limits.minCashWeight)} reserve and any capital left after position, sector and drawdown limits plus whole-share rounding.`

  const cash = limits.startingCapital - invested
  const cashWeight = cash / limits.startingCapital
  const held = holdings.map((h) => eligible.findIndex((a) => a.symbol === h.symbol))
  const finalWeights = holdings.map((h) => h.weight)
  const finalCloses = held.map((i) => closes[i])
  const path = holdings.length ? portfolioPath(finalWeights, finalCloses) : [1]
  const historicalMaxDrawdown = maxDrawdown(path)

  const violations = validatePortfolio(holdings, cashWeight, historicalMaxDrawdown, limits)
  if (violations.length > 0) throw new RiskViolationError(violations)

  const sectorExposure = [...holdings.reduce((m, h) => m.set(h.sector, (m.get(h.sector) ?? 0) + h.weight), new Map<string, number>())]
    .map(([sector, weight]) => ({ sector, weight }))
    .sort((a, b) => b.weight - a.weight)

  const largestPosition = holdings[0]?.weight ?? 0
  const largestSector = sectorExposure[0]?.weight ?? 0
  const checks: RiskCheck[] = [
    {
      rule: 'Largest single position',
      limit: `≤ ${pctLabel(limits.maxPositionWeight)}`,
      actual: pctLabel(largestPosition),
      pass: largestPosition <= limits.maxPositionWeight,
    },
    {
      rule: 'Largest sector',
      limit: `≤ ${pctLabel(limits.maxSectorWeight)}`,
      actual: pctLabel(largestSector),
      pass: largestSector <= limits.maxSectorWeight,
    },
    {
      rule: 'Cash buffer',
      limit: `≥ ${pctLabel(limits.minCashWeight)}`,
      actual: pctLabel(cashWeight),
      pass: cashWeight >= limits.minCashWeight,
    },
    {
      rule: 'Worst historical drawdown (1y)',
      limit: `≤ ${pctLabel(limits.maxDrawdown)}`,
      actual: pctLabel(historicalMaxDrawdown),
      pass: historicalMaxDrawdown <= limits.maxDrawdown,
    },
  ]

  const stressTests = runStressTests(holdings, finalCloses, benchmarkCloses, path, limits)
  const stopLossWarnings = holdings.flatMap((holding) => {
    const asset = eligible.find((candidate) => candidate.symbol === holding.symbol)
    if (!asset) return []
    const historicalMaxDrawdown = maxDrawdown(asset.closes)
    return historicalMaxDrawdown >= limits.stopLossFraction
      ? [{ symbol: holding.symbol, stopLossPrice: holding.stopLossPrice, historicalMaxDrawdown }]
      : []
  })
  const correlationWarnings: CorrelationWarning[] = []
  for (let i = 0; i < holdings.length; i++) {
    for (let j = i + 1; j < holdings.length; j++) {
      const correlation = returnCorrelation(finalCloses[i], finalCloses[j])
      if (correlation !== undefined && correlation >= limits.highCorrelationThreshold) {
        correlationWarnings.push({ symbolA: holdings[i].symbol, symbolB: holdings[j].symbol, correlation })
      }
    }
  }
  return {
    capital: limits.startingCapital,
    invested,
    cash,
    cashWeight,
    cashExplanation,
    holdings,
    sectorExposure,
    checks,
    stressTests,
    stopLossWarnings,
    correlationWarnings,
    historicalMaxDrawdown,
    adjustments,
    excluded,
  }
}

export function runStressTests(
  holdings: readonly Holding[],
  closes: readonly number[][],
  benchmarkCloses: readonly number[],
  path: readonly number[],
  limits: RiskLimits = RISK_LIMITS,
): StressResult[] {
  const result = (scenario: string, description: string, impactFraction: number, basis: StressResult['basis']): StressResult => ({
    scenario,
    description,
    impactFraction,
    impactValue: impactFraction * limits.startingCapital,
    withinDrawdownLimit: -impactFraction <= limits.maxDrawdown,
    basis,
  })

  const marketShock = holdings.reduce((s, h, i) => s + h.weight * beta(closes[i], benchmarkCloses) * -0.1, 0)
  const rateShock = holdings.reduce((s, h) => s + (h.weight * (RATE_HIKE_SECTOR_SENSITIVITY[h.sector] ?? -2)) / 100, 0)
  const worstStretch = worstWindowReturn(path, FORECAST.horizonTradingDays)
  const largest = holdings[0]

  return [
    result(`${FORECAST.benchmarkName} falls 10%`, 'Each holding moves by its 1-year beta to the index.', marketShock, 'historical'),
    result('RBI hikes repo rate by 0.50%', 'Uses assumed sector sensitivities, not measured data.', rateShock, 'assumption'),
    result('Worst 4-week stretch of the past year', 'Replays the portfolio’s worst 20-session window.', worstStretch, 'historical'),
    result(
      largest ? `${largest.symbol} drops 25% overnight` : 'Largest holding drops 25%',
      'Single-stock shock to the biggest position (e.g. bad results or fraud news).',
      largest ? largest.weight * -0.25 : 0,
      'assumption',
    ),
  ]
}
