import type { PortfolioResult, ResearchReport } from '@/lib/types'

export const sampleReport: ResearchReport = {
  id: 'r1',
  createdAt: '2026-12-09T09:30:00.000Z',
  company: { symbol: 'TCS', name: 'Tata Consultancy Services', sector: 'IT' },
  market: {
    symbol: 'TCS',
    price: 3500,
    currency: 'INR',
    asOf: '2026-12-09T09:30:00.000Z',
    fetchedAt: '2026-12-09T09:31:00.000Z',
    return1m: 0.031,
    return3m: 0.08,
    benchmarkReturn1m: 0.012,
    baseRateOutperform: 0.54,
    annualizedVolatility: 0.22,
    maxDrawdown1y: 0.14,
    fiftyTwoWeekHigh: 3800,
    fiftyTwoWeekLow: 3000,
  },
  sources: [
    {
      id: 'S1',
      kind: 'market-data',
      title: 'Tata Consultancy Services — computed price statistics',
      publisher: 'Yahoo Finance (computed by desk)',
      url: 'https://finance.yahoo.com/quote/TCS.NS',
      retrievedAt: '2026-12-09T09:31:00.000Z',
      passage: '1-month return: +3.10%. Annualized volatility over 1 year: 22.0%.',
      trust: 'computed-from-market-data',
    },
    {
      id: 'S2',
      kind: 'news',
      title: 'TCS wins a large deal',
      publisher: 'Reuters',
      url: 'https://example.com/tcs',
      publishedAt: '2026-12-08T09:00:00.000Z',
      retrievedAt: '2026-12-09T09:31:00.000Z',
      passage: 'TCS wins a large deal',
      trust: 'verified-publisher',
    },
  ],
  quarantined: [
    {
      id: 'Q1',
      kind: 'news',
      title: 'Guaranteed 10x multibagger',
      publisher: 'tips.example',
      reasons: ['hype-language', 'untrusted-publisher'],
      details: ['Uses promotional language typical of pump-style tips.'],
    },
  ],
  headlineSentiment: {
    tone: 'positive',
    netScore: 100,
    positive: 1,
    neutral: 0,
    negative: 0,
    headlines: [
      {
        sourceId: 'S2',
        title: 'TCS wins a large deal',
        publisher: 'Reuters',
        tone: 'positive',
      },
    ],
  },
  debate: [
    {
      role: 'bull',
      title: 'Bull analyst',
      stance: 'bullish',
      summary: 'Momentum is positive.',
      risks: ['Valuation'],
      verifiedClaims: [{ id: 'B1', agent: 'bull', text: 'One-month return was 3.1%.', sourceId: 'S1', quote: '1-month return: +3.10%' }],
      rejectedClaims: [
        { agent: 'bull', text: 'Profit doubled.', sourceId: 'S2', quote: 'profit doubled', reason: 'Quote does not appear in S2.' },
      ],
    },
    {
      role: 'bear',
      title: 'Bear analyst',
      stance: 'bearish',
      summary: 'Volatility is high.',
      risks: [],
      verifiedClaims: [
        { id: 'R1', agent: 'bear', text: 'Volatility is 22.0%.', sourceId: 'S1', quote: 'Annualized volatility over 1 year: 22.0%' },
      ],
      rejectedClaims: [],
    },
    {
      role: 'quant',
      title: 'Quant analyst',
      stance: 'neutral',
      summary: 'Base rate near half.',
      risks: [],
      verifiedClaims: [],
      rejectedClaims: [],
    },
  ],
  verdict: {
    thesis: [
      {
        text: 'Slightly favourable.',
        claims: [{ id: 'B1', agent: 'bull', text: 'One-month return was 3.1%.', sourceId: 'S1', quote: '1-month return: +3.10%' }],
      },
    ],
    reasoning: [
      {
        text: 'Anchored on the base rate.',
        claims: [
          { id: 'R1', agent: 'bear', text: 'Volatility is 22.0%.', sourceId: 'S1', quote: 'Annualized volatility over 1 year: 22.0%' },
        ],
      },
    ],
    keyEvidence: [],
    whatWouldChangeTheView: [
      {
        text: 'A sharp fall would weaken the view.',
        claims: [
          { id: 'R1', agent: 'bear', text: 'Volatility is 22.0%.', sourceId: 'S1', quote: 'Annualized volatility over 1 year: 22.0%' },
        ],
      },
    ],
    agentScores: [
      {
        role: 'bull',
        evidenceScore: 8,
        note: {
          text: 'Specific and recent.',
          claims: [{ id: 'B1', agent: 'bull', text: 'One-month return was 3.1%.', sourceId: 'S1', quote: '1-month return: +3.10%' }],
        },
      },
      {
        role: 'bear',
        evidenceScore: 6,
        note: {
          text: 'Reasonable.',
          claims: [
            { id: 'R1', agent: 'bear', text: 'Volatility is 22.0%.', sourceId: 'S1', quote: 'Annualized volatility over 1 year: 22.0%' },
          ],
        },
      },
      { role: 'quant', evidenceScore: 0, note: null },
    ],
  },
  forecast: {
    probabilityOutperform: 0.58,
    judgeRawProbability: 0.7,
    waterfall: {
      priorProbability: 0.54,
      judgeProbability: 0.7,
      evidenceAdjustment: 0.16,
      shrinkFactor: 0.25,
      preCapProbability: 0.58,
      probabilityFloor: 0.25,
      probabilityCeiling: 0.75,
      capAdjustment: 0,
      calibratedProbability: 0.58,
    },
    direction: 'outperform',
    horizonLabel: '4 weeks',
    horizonTradingDays: 20,
    benchmark: 'NIFTY 50',
    statement: '58% probability that Tata Consultancy Services beats the NIFTY 50 over the next 4 weeks.',
    calibrationNote: 'Historical prior 54.0%; evidence was shrunk toward the prior.',
    createdAt: '2026-12-09T09:30:00.000Z',
  },
  explanation: {
    summary: [
      {
        text: 'A plain explanation.',
        claims: [{ id: 'B1', agent: 'bull', text: 'One-month return was 3.1%.', sourceId: 'S1', quote: '1-month return: +3.10%' }],
      },
    ],
    hindiSummary: [
      {
        text: 'सरल व्याख्या।',
        claims: [{ id: 'B1', agent: 'bull', text: 'One-month return was 3.1%.', sourceId: 'S1', quote: '1-month return: +3.10%' }],
      },
    ],
    glossary: [
      {
        term: 'Volatility',
        meaning: {
          text: 'How much a price moves.',
          claims: [
            { id: 'R1', agent: 'bear', text: 'Volatility is 22.0%.', sourceId: 'S1', quote: 'Annualized volatility over 1 year: 22.0%' },
          ],
        },
      },
    ],
  },
  integrity: {
    verifiedClaims: 2,
    rejectedClaims: 1,
    quarantinedItems: 1,
    injectionAttemptsBlocked: 0,
    warnings: ['News feed was unavailable.'],
  },
  disclaimer: 'Educational research only.',
}

export const samplePortfolio: PortfolioResult = {
  capital: 1_000_000,
  invested: 850_000,
  cash: 150_000,
  cashWeight: 0.15,
  cashExplanation: 'Cash includes the required reserve and uninvested capital after constraints.',
  holdings: [
    {
      symbol: 'TCS',
      name: 'Tata Consultancy Services',
      sector: 'IT',
      price: 3500,
      stopLossPrice: 3150,
      shares: 40,
      value: 140_000,
      weight: 0.14,
      probabilityOutperform: 0.65,
    },
  ],
  sectorExposure: [{ sector: 'IT', weight: 0.14 }],
  checks: [
    { rule: 'Largest single position', limit: '≤ 15.0%', actual: '14.0%', pass: true },
    { rule: 'Cash buffer', limit: '≥ 10.0%', actual: '5.0%', pass: false },
  ],
  stressTests: [
    {
      scenario: 'NIFTY 50 falls 10%',
      description: 'Each holding moves by its 1-year beta.',
      impactFraction: -0.022,
      impactValue: -22_454,
      withinDrawdownLimit: true,
      basis: 'historical',
    },
    {
      scenario: 'RBI hikes repo rate by 0.50%',
      description: 'Assumed sensitivities.',
      impactFraction: -0.2,
      impactValue: -200_000,
      withinDrawdownLimit: false,
      basis: 'assumption',
    },
  ],
  stopLossWarnings: [],
  correlationWarnings: [],
  historicalMaxDrawdown: 0.1,
  adjustments: ['IT scaled to the sector cap.'],
  excluded: [{ symbol: 'ITC', reason: 'Forecast 40% is below the 55% needed.' }],
  pricesAsOf: '2026-12-09T09:30:00.000Z',
}
