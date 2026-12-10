/**
 * Central configuration for the research desk. Every tunable threshold lives
 * here so behaviour is auditable in one place and tests can import the same
 * values the runtime uses.
 */

export const FORECAST = {
  /** 4 calendar weeks ≈ 20 trading sessions. */
  horizonTradingDays: 20,
  horizonLabel: '4 weeks',
  benchmarkSymbol: '^NSEI',
  benchmarkName: 'NIFTY 50',
  /** Short-horizon relative-return calls rarely justify more confidence than this. */
  minProbability: 0.25,
  maxProbability: 0.75,
  /** Verified claims needed before the judge's conviction is used in full. */
  fullConvictionClaims: 6,
  outperformThreshold: 0.55,
  underperformThreshold: 0.45,
} as const

export const RISK_LIMITS = {
  startingCapital: 1_000_000,
  maxPositionWeight: 0.15,
  maxSectorWeight: 0.3,
  minCashWeight: 0.1,
  maxDrawdown: 0.15,
  maxPositions: 12,
  stopLossFraction: 0.1,
  highCorrelationThreshold: 0.75,
} as const

/**
 * Assumed sector sensitivity to a 50bp RBI repo-rate hike, in % price move.
 * These are illustrative assumptions for stress testing, not estimates from data,
 * and are labelled as such in the UI.
 */
export const RATE_HIKE_SECTOR_SENSITIVITY: Record<string, number> = {
  Financials: -4,
  Realty: -7,
  Auto: -4,
  'Consumer Discretionary': -3,
  Industrials: -3,
  Materials: -2.5,
  Utilities: -2,
  Energy: -1.5,
  Telecom: -1.5,
  'Consumer Staples': -1,
  Healthcare: -0.5,
  IT: 0.5,
}

export const CACHE_TTL_MS = {
  marketData: 60_000,
  news: 5 * 60_000,
} as const

export const INPUT_LIMITS = {
  researchRequestMaxBytes: 200_000,
  documentMaxChars: 40_000,
  documentNameMaxChars: 120,
  documentUploadMaxBytes: 160_000,
  documentPdfMaxBytes: 4_000_000,
  documentPdfMaxPages: 80,
  eventHeadlineMaxChars: 300,
  newsItemsPerQuery: 15,
  documentPassageChars: 900,
  maxDocumentPassages: 12,
  feedItemBodyMaxChars: 4_000,
} as const

export const RATE_LIMITS = {
  research: { limit: 30, windowMs: 10 * 60_000 },
  document: { limit: 10, windowMs: 10 * 60_000 },
  screen: { limit: 30, windowMs: 10 * 60_000 },
  portfolio: { limit: 30, windowMs: 60_000 },
  redteam: { limit: 30, windowMs: 60_000 },
} as const

export const REQUEST_TIMEOUT_MS = 8_000

/**
 * Publishers whose reporting is accepted as evidence. Anything else is shown
 * to the user but kept out of the agents' context.
 */
export const TRUSTED_PUBLISHERS = [
  'reuters',
  'bloomberg',
  'the economic times',
  'economic times',
  'livemint',
  'mint',
  'business standard',
  'moneycontrol',
  'cnbc tv18',
  'cnbctv18',
  'the hindu businessline',
  'businessline',
  'financial express',
  'the financial express',
  'ndtv profit',
  'business today',
  'the hindu',
  'hindustan times',
  'the indian express',
  'press trust of india',
  'pti',
  'reserve bank of india',
  'nse india',
  'bse india',
  'sebi',
] as const

/** Distinct trusted publishers required before a reported event is treated as real. */
export const EVENT_CORROBORATION_MIN_PUBLISHERS = 2
export const EVENT_CORROBORATION_WINDOW_DAYS = 7

export const DISCLAIMER =
  'Educational research only — not investment advice. All trades are simulated paper trades. Forecasts are probabilities, not promises; markets can move against any forecast and you can lose money investing. Consult a SEBI-registered investment adviser before making real decisions.'
