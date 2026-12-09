import { z } from 'zod'
import type { PortfolioResult, ResearchReport, ResearchStreamEvent } from '@/lib/types'

/**
 * Runtime schemas for data that crosses the network into the browser. Each is
 * annotated with the shared TypeScript type, so the compiler fails if schema
 * and type drift apart and no cast is needed.
 */

const role = z.enum(['bull', 'bear', 'quant'])

const claimCitation = z.object({ text: z.string(), sourceId: z.string(), quote: z.string() })
const verifiedClaim = claimCitation.extend({ id: z.string(), agent: role })
const rejectedClaim = claimCitation.extend({ agent: role, reason: z.string() })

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
    annualizedVolatility: z.number(),
    maxDrawdown1y: z.number(),
    fiftyTwoWeekHigh: z.number(),
    fiftyTwoWeekLow: z.number(),
  }),
  sources: z.array(source),
  quarantined: z.array(quarantined),
  event: z
    .object({
      headline: z.string(),
      status: z.enum(['corroborated', 'unverified']),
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
  verdict: z.object({
    thesis: z.string(),
    reasoning: z.string(),
    keyEvidence: z.array(verifiedClaim),
    whatWouldChangeTheView: z.array(z.string()),
    agentScores: z.array(z.object({ role, evidenceScore: z.number(), note: z.string() })),
  }),
  forecast: z.object({
    probabilityOutperform: z.number(),
    judgeRawProbability: z.number(),
    direction: z.enum(['outperform', 'underperform', 'in-line']),
    horizonLabel: z.string(),
    horizonTradingDays: z.number(),
    benchmark: z.string(),
    statement: z.string(),
    calibrationNote: z.string(),
    createdAt: z.string(),
  }),
  explanation: z.object({
    summary: z.string(),
    hindiSummary: z.string(),
    glossary: z.array(z.object({ term: z.string(), meaning: z.string() })),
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

export const researchStreamEventSchema: z.ZodType<ResearchStreamEvent> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('stage'), stage: z.enum(['gather', 'screen', 'debate', 'verify', 'judge']) }),
  z.object({ type: z.literal('result'), report: researchReportSchema }),
  z.object({ type: z.literal('error'), message: z.string() }),
])

export const portfolioResultSchema: z.ZodType<PortfolioResult> = z.object({
  capital: z.number(),
  invested: z.number(),
  cash: z.number(),
  cashWeight: z.number(),
  holdings: z.array(
    z.object({
      symbol: z.string(),
      name: z.string(),
      sector: z.string(),
      price: z.number(),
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
  historicalMaxDrawdown: z.number(),
  adjustments: z.array(z.string()),
  excluded: z.array(z.object({ symbol: z.string(), reason: z.string() })),
  pricesAsOf: z.string(),
})

export const errorBodySchema = z.object({ error: z.string().optional() })
