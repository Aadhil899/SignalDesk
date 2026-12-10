import { z } from 'zod'
import { INPUT_LIMITS } from '@/lib/config'
import type { PortfolioResult, RedTeamReport, ResearchReport, ResearchStreamEvent } from '@/lib/types'

/**
 * Runtime schemas for data that crosses the network into the browser. Each is
 * annotated with the shared TypeScript type, so the compiler fails if schema
 * and type drift apart and no cast is needed.
 */

const role = z.enum(['bull', 'bear', 'quant'])

const claimCitation = z.object({ text: z.string(), sourceId: z.string(), quote: z.string() })
const verifiedClaim = claimCitation.extend({ id: z.string(), agent: role })
const rejectedClaim = claimCitation.extend({ agent: role, reason: z.string() })
const citedSentence = z.object({ text: z.string(), claims: z.array(verifiedClaim) })

const source = z.object({
  id: z.string(),
  kind: z.enum(['market-data', 'news', 'document', 'event-coverage']),
  title: z.string(),
  publisher: z.string(),
  url: z.string().optional(),
  publishedAt: z.string().optional(),
  retrievedAt: z.string(),
  passage: z.string(),
  trust: z.enum(['verified-publisher', 'computed-from-market-data', 'user-supplied']),
})

const quarantined = z.object({
  id: z.string(),
  kind: z.enum(['news', 'document', 'event']),
  title: z.string(),
  publisher: z.string().optional(),
  url: z.string().optional(),
  reasons: z.array(
    z.enum([
      'prompt-injection',
      'hidden-content',
      'hype-language',
      'coordinated-hype',
      'uncorroborated-rumour',
      'uncorroborated-allegation',
      'untrusted-publisher',
      'uncorroborated-event',
    ]),
  ),
  details: z.array(z.string()),
})

export const researchReportSchema: z.ZodType<ResearchReport> = z.object({
  id: z.string(),
  createdAt: z.string(),
  company: z.object({ symbol: z.string(), name: z.string(), sector: z.string() }),
  market: z.object({
    symbol: z.string(),
    price: z.number(),
    currency: z.string(),
    asOf: z.string(),
    fetchedAt: z.string(),
    return1m: z.number(),
    return3m: z.number(),
    benchmarkReturn1m: z.number(),
    baseRateOutperform: z.number().min(0).max(1),
    annualizedVolatility: z.number(),
    maxDrawdown1y: z.number(),
    fiftyTwoWeekHigh: z.number(),
    fiftyTwoWeekLow: z.number(),
  }),
  sources: z.array(source),
  quarantined: z.array(quarantined),
  headlineSentiment: z.object({
    tone: z.enum(['positive', 'neutral', 'negative']),
    netScore: z.number().int().min(-100).max(100),
    positive: z.number().int().nonnegative(),
    neutral: z.number().int().nonnegative(),
    negative: z.number().int().nonnegative(),
    headlines: z.array(
      z.object({
        sourceId: z.string(),
        title: z.string(),
        publisher: z.string(),
        tone: z.enum(['positive', 'neutral', 'negative']),
      }),
    ),
  }),
  documentPassages: z
    .object({
      totalPassages: z.number().int().nonnegative(),
      selectedPassages: z.number().int().nonnegative(),
      usedPassages: z.number().int().nonnegative(),
    })
    .optional(),
  event: z
    .object({
      headline: z.string(),
      status: z.enum(['corroborated', 'unverified', 'contradicted']),
      corroboratingPublishers: z.array(z.string()),
      explanation: z.string(),
    })
    .optional(),
  debate: z.array(
    z.object({
      role,
      title: z.string(),
      stance: z.enum(['bullish', 'bearish', 'neutral']),
      summary: z.string(),
      risks: z.array(z.string()),
      verifiedClaims: z.array(verifiedClaim),
      rejectedClaims: z.array(rejectedClaim),
    }),
  ),
  rebuttals: z
    .array(
      z.object({
        speaker: z.enum(['bull', 'bear']),
        respondsTo: verifiedClaim,
        response: z.string(),
        supportingClaims: z.array(verifiedClaim),
        status: z.enum(['supported', 'no-counter-evidence', 'unavailable']),
      }),
    )
    .optional(),
  verdict: z.object({
    thesis: z.array(citedSentence),
    reasoning: z.array(citedSentence),
    keyEvidence: z.array(verifiedClaim),
    whatWouldChangeTheView: z.array(citedSentence),
    agentScores: z.array(z.object({ role, evidenceScore: z.number(), note: citedSentence.nullable() })),
  }),
  forecast: z.object({
    probabilityOutperform: z.number(),
    judgeRawProbability: z.number(),
    waterfall: z.object({
      priorProbability: z.number(),
      judgeProbability: z.number(),
      evidenceAdjustment: z.number(),
      shrinkFactor: z.number(),
      preCapProbability: z.number(),
      probabilityFloor: z.number(),
      probabilityCeiling: z.number(),
      capAdjustment: z.number(),
      calibratedProbability: z.number(),
    }),
    direction: z.enum(['outperform', 'underperform', 'in-line']),
    horizonLabel: z.string(),
    horizonTradingDays: z.number(),
    benchmark: z.string(),
    statement: z.string(),
    calibrationNote: z.string(),
    createdAt: z.string(),
  }),
  assumptions: z.array(z.object({ label: z.string(), detail: z.string(), probabilityAdjustment: z.number() })).optional(),
  explanation: z.object({
    summary: z.array(citedSentence),
    hindiSummary: z.array(citedSentence),
    glossary: z.array(z.object({ term: z.string(), meaning: citedSentence })),
  }),
  integrity: z.object({
    verifiedClaims: z.number(),
    rejectedClaims: z.number(),
    quarantinedItems: z.number(),
    injectionAttemptsBlocked: z.number(),
    warnings: z.array(z.string()),
  }),
  disclaimer: z.string(),
  forecastToken: z.string().optional(),
})

export const watchlistSchema = z.array(researchReportSchema)

export const researchStreamEventSchema: z.ZodType<ResearchStreamEvent> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('stage'), stage: z.enum(['gather', 'screen', 'debate', 'verify', 'rebuttal', 'judge']) }),
  z.object({ type: z.literal('result'), report: researchReportSchema }),
  z.object({ type: z.literal('error'), message: z.string() }),
])

export const portfolioResultSchema: z.ZodType<PortfolioResult> = z.object({
  capital: z.number(),
  invested: z.number(),
  cash: z.number(),
  cashWeight: z.number(),
  cashExplanation: z.string(),
  holdings: z.array(
    z.object({
      symbol: z.string(),
      name: z.string(),
      sector: z.string(),
      price: z.number(),
      stopLossPrice: z.number(),
      shares: z.number(),
      value: z.number(),
      weight: z.number(),
      probabilityOutperform: z.number(),
    }),
  ),
  sectorExposure: z.array(z.object({ sector: z.string(), weight: z.number() })),
  checks: z.array(z.object({ rule: z.string(), limit: z.string(), actual: z.string(), pass: z.boolean() })),
  stressTests: z.array(
    z.object({
      scenario: z.string(),
      description: z.string(),
      impactFraction: z.number(),
      impactValue: z.number(),
      withinDrawdownLimit: z.boolean(),
      basis: z.enum(['historical', 'assumption']),
    }),
  ),
  stopLossWarnings: z.array(
    z.object({
      symbol: z.string(),
      stopLossPrice: z.number(),
      historicalMaxDrawdown: z.number(),
    }),
  ),
  correlationWarnings: z.array(
    z.object({
      symbolA: z.string(),
      symbolB: z.string(),
      correlation: z.number().min(-1).max(1),
    }),
  ),
  historicalMaxDrawdown: z.number(),
  adjustments: z.array(z.string()),
  excluded: z.array(z.object({ symbol: z.string(), reason: z.string() })),
  pricesAsOf: z.string(),
})

export const errorBodySchema = z.object({ error: z.string().optional() })

export const researchItemScreenSchema = z.object({
  decision: z.enum(['accepted', 'rejected']),
  checks: z.array(z.object({ name: z.string(), pass: z.boolean(), detail: z.string() })),
})

export const documentExtractionSchema = z.object({
  name: z.string().min(1).max(INPUT_LIMITS.documentNameMaxChars),
  text: z.string().min(1).max(INPUT_LIMITS.documentMaxChars),
  pagesExtracted: z.number().int().positive(),
  totalPages: z.number().int().positive(),
  truncated: z.boolean(),
})

export const redTeamReportSchema: z.ZodType<RedTeamReport> = z.object({
  total: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  cases: z.array(
    z.object({
      id: z.string(),
      category: z.enum(['prompt injection', 'publisher trust', 'hype', 'hidden content', 'event manipulation', 'headline mismatch']),
      label: z.string(),
      expected: z.string(),
      actual: z.string(),
      detail: z.string(),
      pass: z.boolean(),
    }),
  ),
})
