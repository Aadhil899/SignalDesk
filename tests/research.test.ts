import { describe, expect, it } from 'vitest'
import { FORECAST } from '@/lib/config'
import { checkCitation, findUnsupportedNumbers, verifyClaims } from '@/lib/research/citations'
import { brierScore, calibrateProbability, directionFor } from '@/lib/research/forecast'
import { scoreHeadlineSentiment } from '@/lib/research/sentiment'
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

  it('rejects numbers found elsewhere in the source but absent from the quote', () => {
    const marketSource = {
      ...source,
      passage: 'TCS last traded at ₹3500.00; 1-month return: -5.00%; rolling 20-session windows.',
    }
    const check = checkCitation(
      { text: 'TCS shares rose 5% in the past month.', sourceId: 'S1', quote: 'TCS last traded at ₹3500.00' },
      new Map([['S1', marketSource]]),
    )
    expect(check).toMatchObject({ ok: false, reason: expect.stringContaining('cited quote') })
  })

  it('rejects claim directions that conflict with the cited change sign', () => {
    const marketSource = {
      ...source,
      passage: 'TCS last traded at ₹3500.00; 1-month return: -5.00%; rolling 20-session windows.',
    }
    const check = checkCitation(
      { text: 'TCS shares rose 5% in the past month.', sourceId: 'S1', quote: '1-month return: -5.00%' },
      new Map([['S1', marketSource]]),
    )
    expect(check).toMatchObject({ ok: false, reason: expect.stringContaining('direction') })
  })

  it('requires loaded terms in the claim to appear in the quote', () => {
    const marketSource = { ...source, passage: 'TCS last traded at ₹3500.00; rolling 20-session windows.' }
    const check = checkCitation(
      { text: 'TCS is under a SEBI fraud investigation.', sourceId: 'S1', quote: 'TCS last traded at ₹3500.00' },
      new Map([['S1', marketSource]]),
    )
    expect(check).toMatchObject({ ok: false, reason: expect.stringContaining('fraud') })
  })

  it.each([
    ['TCS profit grew 20% this quarter.', 'Number(s) 20'],
    ['TCS profit doubled this quarter.', 'Loaded term "doubled"'],
  ])('rejects unsupported financial claims: %s', (text, reason) => {
    const marketSource = {
      ...source,
      passage: 'TCS last traded at ₹3500.00; 1-month return: -5.00%; rolling 20-session windows.',
    }
    const check = checkCitation({ text, sourceId: 'S1', quote: 'TCS last traded at ₹3500.00' }, new Map([['S1', marketSource]]))
    expect(check).toMatchObject({ ok: false, reason: expect.stringContaining(reason) })
  })

  it('accepts a negative direction when the quoted return is negative', () => {
    const marketSource = {
      ...source,
      passage: 'TCS last traded at ₹3500.00; 1-month return: -5.00%; rolling 20-session windows.',
    }
    const check = checkCitation(
      { text: 'TCS shares fell 5% in the past month.', sourceId: 'S1', quote: '1-month return: -5.00%' },
      new Map([['S1', marketSource]]),
    )
    expect(check.ok).toBe(true)
  })

  it('rejects citations to unknown or quarantined sources', () => {
    const { verified, rejected } = verifyClaims('bull', [{ text: 'x', sourceId: 'S9', quote: 'some long quoted passage' }], sources)
    expect(verified).toHaveLength(0)
    expect(rejected[0].reason).toMatch(/unknown or quarantined/)
  })

  it('flags numbers in free text that no evidence supports', () => {
    expect(findUnsupportedNumbers('Margin of 21.1% and growth of 40%', [source.passage])).toEqual([40])
  })

  it('allows 20 and 50 only next to NIFTY or sessions', () => {
    expect(findUnsupportedNumbers('50% return and 20% profit; NIFTY 50 over 20 sessions.', [source.passage])).toEqual([50, 20])
  })
})

describe('forecast calibration', () => {
  it('shrinks the judge evidence adjustment toward the historical prior when evidence is thin', () => {
    const thin = calibrateProbability({ priorProbability: 0.6, judgeProbability: 0.9, verifiedClaims: 1, rejectedClaims: 3 })
    const strong = calibrateProbability({ priorProbability: 0.6, judgeProbability: 0.9, verifiedClaims: 8, rejectedClaims: 0 })
    expect(thin.probability).toBeLessThan(strong.probability)
    expect(thin.probability).toBeGreaterThanOrEqual(0.6)
    expect(thin.evidenceAdjustment).toBeCloseTo(0.3)
    expect(thin.shrinkFactor).toBeCloseTo(0.1875)
  })

  describe('headline sentiment', () => {
    it('classifies only accepted news sources and reports a normalized net score', () => {
      const result = scoreHeadlineSentiment([
        { ...source, kind: 'news', id: 'S2', title: 'TCS revenue grows after a major order win' },
        { ...source, kind: 'news', id: 'S3', title: 'TCS profit falls as margins weaken' },
        { ...source, kind: 'news', id: 'S4', title: 'TCS reports quarterly results' },
        { ...source, kind: 'market-data', id: 'S5', title: 'TCS gains 5%' },
      ])

      expect(result).toMatchObject({
        tone: 'neutral',
        netScore: 0,
        positive: 1,
        neutral: 1,
        negative: 1,
        headlines: [
          { sourceId: 'S2', tone: 'positive' },
          { sourceId: 'S3', tone: 'negative' },
          { sourceId: 'S4', tone: 'neutral' },
        ],
      })
    })

    it('returns neutral zero when no accepted news sources exist', () => {
      expect(scoreHeadlineSentiment([source])).toMatchObject({
        tone: 'neutral',
        netScore: 0,
        positive: 0,
        neutral: 0,
        negative: 0,
        headlines: [],
      })
    })
  })

  it('never exceeds the configured confidence bounds', () => {
    expect(calibrateProbability({ priorProbability: 0.5, judgeProbability: 1, verifiedClaims: 50, rejectedClaims: 0 }).probability).toBe(
      FORECAST.maxProbability,
    )
    expect(calibrateProbability({ priorProbability: 0.5, judgeProbability: 0, verifiedClaims: 50, rejectedClaims: 0 }).probability).toBe(
      FORECAST.minProbability,
    )
  })

  it('reports the prior, evidence adjustment, shrinkage and cap separately', () => {
    const waterfall = calibrateProbability({ priorProbability: 0.4, judgeProbability: 0.8, verifiedClaims: 3, rejectedClaims: 0 })

    expect(waterfall).toMatchObject({
      priorProbability: 0.4,
      judgeProbability: 0.8,
      evidenceAdjustment: 0.4,
      shrinkFactor: 0.5,
      preCapProbability: 0.6,
      capAdjustment: 0,
      probability: 0.6,
    })
  })

  it('uses the historical prior when the judge output is non-numeric', () => {
    expect(
      calibrateProbability({ priorProbability: 0.57, judgeProbability: Number.NaN, verifiedClaims: 6, rejectedClaims: 0 }).probability,
    ).toBe(0.57)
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
