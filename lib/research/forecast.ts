import { FORECAST } from '@/lib/config'
import type { Forecast, ForecastDirection } from '@/lib/types'

export interface CalibrationInput {
  judgeProbability: number
  priorProbability: number
  verifiedClaims: number
  rejectedClaims: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const roundCalculation = (value: number) => Math.round(value * 1_000_000) / 1_000_000
const formatProbability = (value: number) => `${(value * 100).toFixed(1)}%`
const formatPoints = (value: number) => `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)} percentage points`

/**
 * Shrinks the judge's probability toward 50% when evidence is thin or when
 * agents produced many unverifiable claims, then caps the result. A desk that
 * cannot cite much should not sound confident.
 */
export function calibrateProbability({ judgeProbability, priorProbability, verifiedClaims, rejectedClaims }: CalibrationInput): {
  probability: number
  priorProbability: number
  judgeProbability: number
  evidenceAdjustment: number
  shrinkFactor: number
  preCapProbability: number
  capAdjustment: number
} {
  const prior = roundCalculation(clamp(Number.isFinite(priorProbability) ? priorProbability : 0.5, 0, 1))
  const raw = roundCalculation(clamp(Number.isFinite(judgeProbability) ? judgeProbability : prior, 0, 1))
  const evidenceFactor = clamp(verifiedClaims / FORECAST.fullConvictionClaims, 0.3, 1)
  const totalClaims = verifiedClaims + rejectedClaims
  const rejectionRatio = totalClaims === 0 ? 1 : rejectedClaims / totalClaims
  const shrinkFactor = evidenceFactor * (1 - 0.5 * rejectionRatio)
  const evidenceAdjustment = raw - prior
  const preCapProbability = prior + evidenceAdjustment * shrinkFactor
  const cappedProbability = clamp(preCapProbability, FORECAST.minProbability, FORECAST.maxProbability)
  const probability = Math.round(cappedProbability * 100) / 100
  return {
    probability,
    priorProbability: prior,
    judgeProbability: raw,
    evidenceAdjustment: roundCalculation(evidenceAdjustment),
    shrinkFactor: roundCalculation(shrinkFactor),
    preCapProbability: roundCalculation(preCapProbability),
    capAdjustment: roundCalculation(cappedProbability - preCapProbability),
  }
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
  const calibration = calibrateProbability(input)
  const { probability, shrinkFactor } = calibration
  const adjusted = Math.abs(probability - calibration.judgeProbability) >= 0.005
  const capNote =
    Math.abs(calibration.capAdjustment) < 1e-9
      ? 'No probability cap was needed.'
      : `The ${formatProbability(FORECAST.minProbability)}–${formatProbability(FORECAST.maxProbability)} bounds changed the result by ${formatPoints(calibration.capAdjustment)}.`
  return {
    probabilityOutperform: probability,
    judgeRawProbability: calibration.judgeProbability,
    waterfall: {
      priorProbability: calibration.priorProbability,
      judgeProbability: calibration.judgeProbability,
      evidenceAdjustment: calibration.evidenceAdjustment,
      shrinkFactor,
      preCapProbability: calibration.preCapProbability,
      probabilityFloor: FORECAST.minProbability,
      probabilityCeiling: FORECAST.maxProbability,
      capAdjustment: calibration.capAdjustment,
      calibratedProbability: probability,
    },
    direction: directionFor(probability),
    horizonLabel: FORECAST.horizonLabel,
    horizonTradingDays: FORECAST.horizonTradingDays,
    benchmark: FORECAST.benchmarkName,
    statement: forecastStatement(companyName, probability),
    calibrationNote: `Historical prior ${formatProbability(calibration.priorProbability)}; judge estimate ${formatProbability(calibration.judgeProbability)} (${formatPoints(calibration.evidenceAdjustment)} evidence adjustment). ${Math.round(shrinkFactor * 100)}% of that adjustment was retained after shrinkage because ${input.verifiedClaims} claims were verified and ${input.rejectedClaims} rejected. Pre-cap result ${formatProbability(calibration.preCapProbability)}. ${capNote}${adjusted ? '' : ' The result was effectively unchanged.'}`,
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
