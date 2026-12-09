/**
 * Types shared by the server pipeline and the client UI.
 * This module must stay free of server-only imports.
 */

export type SourceKind = 'market-data' | 'news' | 'document' | 'event-coverage'

export interface Source {
  /** Stable ID within a report, e.g. "S1". Agents cite by this ID. */
  id: string
  kind: SourceKind
  title: string
  publisher: string
  url?: string
  publishedAt?: string
  retrievedAt: string
  /** The exact text agents may quote from. */
  passage: string
  trust: 'verified-publisher' | 'computed-from-market-data' | 'user-supplied'
}

export type QuarantineReason =
  | 'prompt-injection'
  | 'hidden-content'
  | 'hype-language'
  | 'coordinated-hype'
  | 'uncorroborated-rumour'
  | 'untrusted-publisher'
  | 'uncorroborated-event'

export interface QuarantinedItem {
  id: string
  kind: 'news' | 'document' | 'event'
  title: string
  publisher?: string
  url?: string
  reasons: QuarantineReason[]
  details: string[]
}

export interface ClaimCitation {
  text: string
  sourceId: string
  quote: string
}

export interface VerifiedClaim extends ClaimCitation {
  id: string
  agent: AgentRole
}

export interface RejectedClaim extends ClaimCitation {
  agent: AgentRole
  reason: string
}

export type AgentRole = 'bull' | 'bear' | 'quant'

export interface AgentArgument {
  role: AgentRole
  title: string
  stance: 'bullish' | 'bearish' | 'neutral'
  summary: string
  risks: string[]
  verifiedClaims: VerifiedClaim[]
  rejectedClaims: RejectedClaim[]
}

export type ForecastDirection = 'outperform' | 'underperform' | 'in-line'

export interface Forecast {
  probabilityOutperform: number
  judgeRawProbability: number
  direction: ForecastDirection
  horizonLabel: string
  horizonTradingDays: number
  benchmark: string
  statement: string
  calibrationNote: string
  createdAt: string
}

export interface AgentScore {
  role: AgentRole
  evidenceScore: number
  note: string
}

export interface Verdict {
  thesis: string
  reasoning: string
  keyEvidence: VerifiedClaim[]
  whatWouldChangeTheView: string[]
  agentScores: AgentScore[]
}

export interface Explanation {
  summary: string
  hindiSummary: string
  glossary: { term: string; meaning: string }[]
}

export interface EventVerification {
  headline: string
  status: 'corroborated' | 'unverified'
  corroboratingPublishers: string[]
  explanation: string
}

export interface MarketSnapshot {
  symbol: string
  price: number
  currency: string
  asOf: string
  fetchedAt: string
  return1m: number
  return3m: number
  benchmarkReturn1m: number
  annualizedVolatility: number
  maxDrawdown1y: number
  fiftyTwoWeekHigh: number
  fiftyTwoWeekLow: number
}

export interface Integrity {
  verifiedClaims: number
  rejectedClaims: number
  quarantinedItems: number
  injectionAttemptsBlocked: number
  warnings: string[]
}

export interface ResearchReport {
  id: string
  createdAt: string
  company: { symbol: string; name: string; sector: string }
  market: MarketSnapshot
  sources: Source[]
  quarantined: QuarantinedItem[]
  event?: EventVerification
  debate: AgentArgument[]
  verdict: Verdict
  forecast: Forecast
  explanation: Explanation
  integrity: Integrity
  disclaimer: string
  /** Server-issued proof of the forecast, present when signing is configured. */
  forecastToken?: string
}

export type ResearchStage = 'gather' | 'screen' | 'debate' | 'verify' | 'judge'

export type ResearchStreamEvent =
  { type: 'stage'; stage: ResearchStage } | { type: 'result'; report: ResearchReport } | { type: 'error'; message: string }

export interface PortfolioCandidate {
  symbol: string
  probabilityOutperform: number
  /** Token from the research response that proves the probability was issued by the server. */
  token?: string
}

export interface Holding {
  symbol: string
  name: string
  sector: string
  price: number
  shares: number
  value: number
  weight: number
  probabilityOutperform: number
}

export interface RiskCheck {
  rule: string
  limit: string
  actual: string
  pass: boolean
}

export interface StressResult {
  scenario: string
  description: string
  /** Portfolio change as a fraction of capital: -0.022 means -2.2%. */
  impactFraction: number
  impactValue: number
  withinDrawdownLimit: boolean
  basis: 'historical' | 'assumption'
}

export interface PortfolioResult {
  capital: number
  invested: number
  cash: number
  cashWeight: number
  holdings: Holding[]
  sectorExposure: { sector: string; weight: number }[]
  checks: RiskCheck[]
  stressTests: StressResult[]
  historicalMaxDrawdown: number
  adjustments: string[]
  excluded: { symbol: string; reason: string }[]
  pricesAsOf: string
}
