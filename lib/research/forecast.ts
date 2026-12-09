import { FORECAST } from '@/lib/config'
import type { Forecast, ForecastDirection } from '@/lib/types'

export interface CalibrationInput {
  judgeProbability: number
  verifiedClaims: number
  rejectedClaims: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * Shrinks the judge's probability toward 50% when evidence is thin or when
 * agents produced many unverifiable claims, then caps the result. A desk that
 * cannot cite much should not sound confident.
 */
export function calibrateProbability({ judgeProbability, verifiedClaims, rejectedClaims }: CalibrationInput): {
  probability: number
  shrinkFactor: number
} {
  const raw = clamp(Number.isFinite(judgeProbability) ? judgeProbability : 0.5, 0, 1)
  const evidenceFactor = clamp(verifiedClaims / FORECAST.fullConvictionClaims, 0.3, 1)
  const totalClaims = verifiedClaims + rejectedClaims
  const rejectionRatio = totalClaims === 0 ? 1 : rejectedClaims / totalClaims
  const shrinkFactor = evidenceFactor * (1 - 0.5 * rejectionRatio)
  const probability = clamp(0.5 + (raw - 0.5) * shrinkFactor, FORECAST.minProbability, FORECAST.maxProbability)
  return { probability: Math.round(probability * 100) / 100, shrinkFactor }
}

export function directionFor(probability: number): ForecastDirection {
  if (probability >= FORECAST.outperformThreshold) return 'outperform'
  if (probability <= FORECAST.underperformThreshold) return 'underperform'
  return 'in-line'
}

export function forecastStatement(companyName: string, probability: number): string {
  const pct = Math.round(probability * 100)
  return `${pct}% probability that ${companyName} beats the ${FORECAST.benchmarkName} over the next ${FORECAST.horizonLabel}.`
}

export function buildForecast(companyName: string, input: CalibrationInput, now = new Date()): Forecast {
  const { probability, shrinkFactor } = calibrateProbability(input)
  const adjusted = Math.abs(probability - input.judgeProbability) >= 0.005
  return {
    probabilityOutperform: probability,
    judgeRawProbability: input.judgeProbability,
    direction: directionFor(probability),
    horizonLabel: FORECAST.horizonLabel,
    horizonTradingDays: FORECAST.horizonTradingDays,
    benchmark: FORECAST.benchmarkName,
    statement: forecastStatement(companyName, probability),
    calibrationNote: adjusted
      ? `Judge estimated ${Math.round(input.judgeProbability * 100)}%. Adjusted toward 50% (evidence strength ${Math.round(shrinkFactor * 100)}%) because ${input.verifiedClaims} claims were verified and ${input.rejectedClaims} rejected.`
      : 'Judge estimate used as-is: evidence was strong and fully verified.',
    createdAt: now.toISOString(),
  }
}

/**
 * Brier score for resolved binary forecasts (0 = perfect, 0.25 = always saying 50%).
 * Used to evaluate the desk once forecast horizons have elapsed.
 */
export function brierScore(outcomes: readonly { probability: number; happened: boolean }[]): number {
  if (outcomes.length === 0) return Number.NaN
  const total = outcomes.reduce((sum, o) => sum + (o.probability - (o.happened ? 1 : 0)) ** 2, 0)
  return total / outcomes.length
}
