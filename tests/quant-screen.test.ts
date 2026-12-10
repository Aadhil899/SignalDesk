import { describe, expect, it } from 'vitest'
import { rankQuantScreen } from '@/lib/portfolio/quant-screen'
import { sampleReport } from './helpers/report'

function report(symbol: string, outperformanceRate: number, relativeReturn1m: number, volatility: number) {
  return {
    ...sampleReport,
    company: { ...sampleReport.company, symbol, name: symbol },
    market: {
      ...sampleReport.market,
      baseRateOutperform: outperformanceRate,
      return1m: relativeReturn1m,
      benchmarkReturn1m: 0,
      annualizedVolatility: volatility,
    },
  }
}

describe('model-free quant screen', () => {
  it('ranks by historical outperformance, relative return, then lower volatility and returns three', () => {
    const ranked = rankQuantScreen([
      report('INFY', 0.7, 0.02, 0.4),
      report('RELIANCE', 0.7, 0.02, 0.2),
      report('HDFCBANK', 0.7, 0.01, 0.1),
      report('TCS', 0.65, 0.1, 0.05),
    ])

    expect(ranked.map(({ symbol }) => symbol)).toEqual(['RELIANCE', 'INFY', 'HDFCBANK'])
  })

  it('skips reports without finite market metrics', () => {
    expect(rankQuantScreen([report('TCS', 0.5, 0, Number.NaN)])).toEqual([])
  })
})
