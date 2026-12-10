import { describe, expect, it } from 'vitest'
import { annualizedVolatility, maxDrawdown, pctReturn } from '@/lib/analytics/indicators'
import { RISK_LIMITS } from '@/lib/config'
import { formatSignedPct } from '@/lib/format'
import { type AssetInput, buildPortfolio, validatePortfolio } from '@/lib/portfolio/risk'
import { findCompany } from '@/lib/universe'

function series(start: number, dailyDrift: number, wobble: number, length = 260): number[] {
  return Array.from({ length }, (_, i) => start * (1 + dailyDrift) ** i * (1 + wobble * Math.sin(i / 3)))
}

const benchmark = series(24000, 0.0003, 0.01)

/** Builds an asset from the real universe so sectors and tickers always match the app. */
const asset = (symbol: string, probabilityOutperform: number, wobble = 0.015): AssetInput => {
  const company = findCompany(symbol)
  if (!company) throw new Error(`${symbol} is not in the universe`)
  const closes = series(1000, 0.0004, wobble)
  return { symbol, name: company.name, sector: company.sector, probabilityOutperform, price: closes.at(-1)!, closes }
}

describe('indicators', () => {
  it('computes returns and drawdown', () => {
    expect(pctReturn([100, 110], 1)).toBeCloseTo(0.1)
    expect(maxDrawdown([100, 120, 90, 130])).toBeCloseTo(0.25)
    expect(annualizedVolatility([100, 100, 100])).toBe(0)
  })
})

describe('portfolio construction', () => {
  const result = buildPortfolio(
    [asset('HDFCBANK', 0.7), asset('ICICIBANK', 0.7), asset('SBIN', 0.7), asset('TCS', 0.65), asset('ITC', 0.4)],
    benchmark,
  )

  it('uses sectors from the real universe', () => {
    expect(new Set(result.holdings.map((h) => h.sector))).toEqual(new Set(['Financials', 'IT']))
  })

  it('never buys a stock forecast to lag the index', () => {
    expect(result.holdings.map((h) => h.symbol)).not.toContain('ITC')
    expect(result.excluded.map((e) => e.symbol)).toContain('ITC')
  })

  it('respects position, sector and cash limits', () => {
    for (const h of result.holdings) expect(h.weight).toBeLessThanOrEqual(RISK_LIMITS.maxPositionWeight + 1e-9)
    const financials = result.holdings.filter((h) => h.sector === 'Financials').reduce((s, h) => s + h.weight, 0)
    expect(financials).toBeLessThanOrEqual(RISK_LIMITS.maxSectorWeight + 1e-9)
    expect(result.cashWeight).toBeGreaterThanOrEqual(RISK_LIMITS.minCashWeight)
  })

  it('records an adjustment when the sector cap binds', () => {
    expect(result.adjustments.some((a) => a.startsWith('Financials'))).toBe(true)
  })

  it('stays within the drawdown limit on historical prices', () => {
    expect(result.historicalMaxDrawdown).toBeLessThanOrEqual(RISK_LIMITS.maxDrawdown + 1e-9)
    expect(result.checks.every((c) => c.pass)).toBe(true)
  })

  it('only holds whole shares and accounts for every rupee', () => {
    for (const h of result.holdings) expect(Number.isInteger(h.shares)).toBe(true)
    expect(result.invested + result.cash).toBeCloseTo(RISK_LIMITS.startingCapital, 0)
  })

  it('reports a stress test for a rate hike', () => {
    expect(result.stressTests.some((s) => /rate|repo|RBI/i.test(s.scenario))).toBe(true)
  })

  it('returns an all-cash portfolio when nothing is forecast to win', () => {
    const empty = buildPortfolio([asset('ITC', 0.4)], benchmark)
    expect(empty.holdings).toHaveLength(0)
    expect(empty.cash).toBe(RISK_LIMITS.startingCapital)
    expect(empty.cashExplanation).toMatch(/no researched company met the 55% forecast threshold/)
  })

  it('warns when a holding historically crossed its paper stop-loss', () => {
    const volatile = asset('TCS', 0.7)
    const closes = Array.from({ length: 260 }, (_, index) => 1_000 + index)
    for (let index = 250; index < closes.length; index++) closes[index] = 1_250 - (index - 249) * 25
    const result = buildPortfolio([{ ...volatile, closes, price: closes.at(-1)! }], benchmark)

    expect(result.stopLossWarnings).toMatchObject([
      {
        symbol: 'TCS',
        historicalMaxDrawdown: expect.any(Number),
      },
    ])
    expect(result.holdings[0].stopLossPrice).toBeCloseTo(result.holdings[0].price * (1 - RISK_LIMITS.stopLossFraction), 2)
  })

  it('warns when held daily returns are highly correlated', () => {
    const tcs = asset('TCS', 0.7)
    const infy = { ...asset('INFY', 0.7), closes: tcs.closes }
    const result = buildPortfolio([tcs, infy], benchmark)

    expect(result.correlationWarnings).toMatchObject([{ correlation: 1 }])
  })
})

describe('stress tests (regression: figures were shown 100x too small)', () => {
  const result = buildPortfolio([asset('HDFCBANK', 0.7), asset('TCS', 0.65), asset('LT', 0.6)], benchmark)

  it('reports impacts as fractions of capital that agree with the rupee impact', () => {
    for (const s of result.stressTests) {
      expect(s.impactValue).toBeCloseTo(s.impactFraction * RISK_LIMITS.startingCapital, 6)
      // A paper portfolio cannot lose more than all of its capital.
      expect(Math.abs(s.impactFraction)).toBeLessThanOrEqual(1)
    }
  })

  it('shows a meaningful percentage rather than -0.0%', () => {
    const single = result.stressTests.find((s) => s.scenario.endsWith('drops 25% overnight'))
    expect(single).toBeDefined()
    const largest = result.holdings[0]
    expect(single!.impactFraction).toBeCloseTo(-0.25 * largest.weight, 10)
    // The exact string the panel renders: formatSignedPct(impactFraction).
    expect(formatSignedPct(single!.impactFraction)).toBe(`-${(0.25 * largest.weight * 100).toFixed(1)}%`)
    expect(formatSignedPct(single!.impactFraction)).not.toBe('-0.0%')
  })

  it('applies the assumed rate-hike sensitivities per sector', () => {
    const rate = result.stressTests.find((s) => /repo/i.test(s.scenario))!
    const sensitivity: Record<string, number> = { Financials: -4, IT: 0.5, Industrials: -3 }
    const expected = result.holdings.reduce((sum, h) => sum + (h.weight * sensitivity[h.sector]) / 100, 0)
    expect(rate.impactFraction).toBeCloseTo(expected, 10)
  })
})

describe('independent portfolio validation', () => {
  it('flags every breached limit', () => {
    const violations = validatePortfolio(
      [
        { symbol: 'A', sector: 'X', weight: 0.4 },
        { symbol: 'B', sector: 'Y', weight: -0.1 },
      ],
      0.02,
      0.5,
    )
    const rules = violations.map((v) => v.rule)
    expect(rules).toEqual(expect.arrayContaining(['No short positions', 'Position limit', 'Sector limit', 'Cash buffer', 'Drawdown limit']))
  })
})
