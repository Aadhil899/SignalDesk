import { describe, expect, it } from 'vitest'
import { FORECAST } from '@/lib/config'
import { checkCitation, findUnsupportedNumbers, verifyClaims } from '@/lib/research/citations'
import { brierScore, calibrateProbability, directionFor } from '@/lib/research/forecast'
import type { Source } from '@/lib/types'

const source = {
  id: 'S1',
  title: 'Q2 results',
  publisher: 'NSE filing',
  retrievedAt: '2026-12-09T00:00:00Z',
  passage: 'Net profit rose 14.2% to ₹6,212 crore while operating margin held at 21.1%.',
} as Source
const sources = new Map([[source.id, source]])

describe('citation verification', () => {
  it('accepts a claim whose quote and numbers appear in the source', () => {
    const check = checkCitation({ text: 'Profit grew 14.2%.', sourceId: 'S1', quote: 'net profit rose 14.2% to ₹6,212 crore' }, sources)
    expect(check.ok).toBe(true)
  })

  it('rejects a fabricated quote', () => {
    const check = checkCitation({ text: 'Profit doubled.', sourceId: 'S1', quote: 'net profit doubled year on year' }, sources)
    expect(check.ok).toBe(false)
  })

  it('rejects a real quote attached to an invented number', () => {
    const check = checkCitation({ text: 'Profit grew 31%.', sourceId: 'S1', quote: 'net profit rose 14.2% to ₹6,212 crore' }, sources)
    expect(check.ok).toBe(false)
  })

  it('rejects citations to unknown or quarantined sources', () => {
    const { verified, rejected } = verifyClaims('bull', [{ text: 'x', sourceId: 'S9', quote: 'some long quoted passage' }], sources)
    expect(verified).toHaveLength(0)
    expect(rejected[0].reason).toMatch(/unknown or quarantined/)
  })

  it('flags numbers in free text that no evidence supports', () => {
    expect(findUnsupportedNumbers('Margin of 21.1% and growth of 40%', [source.passage])).toEqual([40])
  })
})

describe('forecast calibration', () => {
  it('shrinks confidence toward 50% when evidence is thin', () => {
    const thin = calibrateProbability({ judgeProbability: 0.9, verifiedClaims: 1, rejectedClaims: 3 })
    const strong = calibrateProbability({ judgeProbability: 0.9, verifiedClaims: 8, rejectedClaims: 0 })
    expect(thin.probability).toBeLessThan(strong.probability)
    expect(thin.probability).toBeGreaterThanOrEqual(0.5)
  })

  it('never exceeds the configured confidence bounds', () => {
    expect(calibrateProbability({ judgeProbability: 1, verifiedClaims: 50, rejectedClaims: 0 }).probability).toBe(FORECAST.maxProbability)
    expect(calibrateProbability({ judgeProbability: 0, verifiedClaims: 50, rejectedClaims: 0 }).probability).toBe(FORECAST.minProbability)
  })

  it('treats a non-numeric judge output as a coin flip', () => {
    expect(calibrateProbability({ judgeProbability: Number.NaN, verifiedClaims: 6, rejectedClaims: 0 }).probability).toBe(0.5)
  })

  it('maps probabilities to directions using the thresholds', () => {
    expect(directionFor(0.6)).toBe('outperform')
    expect(directionFor(0.5)).toBe('in-line')
    expect(directionFor(0.4)).toBe('underperform')
  })

  it('computes a Brier score for scoring forecasts later', () => {
    expect(
      brierScore([
        { probability: 1, happened: true },
        { probability: 0, happened: false },
      ]),
    ).toBe(0)
    expect(brierScore([{ probability: 0.5, happened: true }])).toBe(0.25)
  })
})
