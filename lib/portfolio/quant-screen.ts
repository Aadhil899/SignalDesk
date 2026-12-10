import type { ResearchReport } from '@/lib/types'

export interface QuantScreenPick {
  symbol: string
  name: string
  outperformanceRate: number
  relativeReturn1m: number
  annualizedVolatility: number
}

export function rankQuantScreen(reports: readonly ResearchReport[], limit = 3): QuantScreenPick[] {
  return reports
    .map(({ company, market }) => ({
      symbol: company.symbol,
      name: company.name,
      outperformanceRate: market.baseRateOutperform,
      relativeReturn1m: market.return1m - market.benchmarkReturn1m,
      annualizedVolatility: market.annualizedVolatility,
    }))
    .filter((pick) => [pick.outperformanceRate, pick.relativeReturn1m, pick.annualizedVolatility].every(Number.isFinite))
    .sort(
      (a, b) =>
        b.outperformanceRate - a.outperformanceRate ||
        b.relativeReturn1m - a.relativeReturn1m ||
        a.annualizedVolatility - b.annualizedVolatility ||
        a.symbol.localeCompare(b.symbol),
    )
    .slice(0, limit)
}
