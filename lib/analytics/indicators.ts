/** Pure, dependency-free market statistics. All inputs are chronological. */

export interface PricePoint {
  /** ISO date (YYYY-MM-DD) in exchange time. */
  date: string
  close: number
}

const TRADING_DAYS_PER_YEAR = 252

export function pctReturn(closes: readonly number[], lookback: number): number {
  if (closes.length <= lookback || lookback <= 0) return Number.NaN
  const start = closes[closes.length - 1 - lookback]
  const end = closes[closes.length - 1]
  return start > 0 ? end / start - 1 : Number.NaN
}

export function dailyReturns(closes: readonly number[]): number[] {
  const returns: number[] = []
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0) returns.push(closes[i] / closes[i - 1] - 1)
  }
  return returns
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

export function annualizedVolatility(closes: readonly number[]): number {
  const returns = dailyReturns(closes)
  if (returns.length < 2) return Number.NaN
  const avg = mean(returns)
  const variance = returns.reduce((sum, r) => sum + (r - avg) ** 2, 0) / (returns.length - 1)
  return Math.sqrt(variance * TRADING_DAYS_PER_YEAR)
}

/** Largest peak-to-trough decline, returned as a positive fraction (0.2 = -20%). */
export function maxDrawdown(values: readonly number[]): number {
  let peak = Number.NEGATIVE_INFINITY
  let worst = 0
  for (const value of values) {
    peak = Math.max(peak, value)
    if (peak > 0) worst = Math.max(worst, 1 - value / peak)
  }
  return worst
}

/** Worst return over any rolling window of `window` sessions. */
export function worstWindowReturn(values: readonly number[], window: number): number {
  let worst = 0
  for (let i = window; i < values.length; i++) {
    if (values[i - window] > 0) worst = Math.min(worst, values[i] / values[i - window] - 1)
  }
  return worst
}

/** Keep only dates present in both series, preserving order. */
export function alignSeries(a: readonly PricePoint[], b: readonly PricePoint[]): { dates: string[]; a: number[]; b: number[] } {
  const bByDate = new Map(b.map((p) => [p.date, p.close]))
  const dates: string[] = []
  const alignedA: number[] = []
  const alignedB: number[] = []
  for (const point of a) {
    const other = bByDate.get(point.date)
    if (other !== undefined) {
      dates.push(point.date)
      alignedA.push(point.close)
      alignedB.push(other)
    }
  }
  return { dates, a: alignedA, b: alignedB }
}

/**
 * Share of rolling windows in which the stock beat the benchmark.
 * This is the empirical base rate the forecast is anchored to.
 */
export function outperformanceRate(stock: readonly number[], benchmark: readonly number[], window: number): number {
  let wins = 0
  let total = 0
  for (let i = window; i < Math.min(stock.length, benchmark.length); i++) {
    const stockReturn = stock[i] / stock[i - window] - 1
    const benchReturn = benchmark[i] / benchmark[i - window] - 1
    if (Number.isFinite(stockReturn) && Number.isFinite(benchReturn)) {
      total++
      if (stockReturn > benchReturn) wins++
    }
  }
  return total === 0 ? Number.NaN : wins / total
}

/** Align any number of series on the dates they all share. */
export function alignMany(series: readonly (readonly PricePoint[])[]): { dates: string[]; closes: number[][] } {
  if (series.length === 0) return { dates: [], closes: [] }
  const maps = series.map((s) => new Map(s.map((p) => [p.date, p.close])))
  const dates = series[0].map((p) => p.date).filter((date) => maps.every((m) => m.has(date)))
  return { dates, closes: maps.map((m) => dates.map((date) => m.get(date) as number)) }
}

export function beta(stock: readonly number[], benchmark: readonly number[]): number {
  const rs = dailyReturns(stock)
  const rb = dailyReturns(benchmark)
  const n = Math.min(rs.length, rb.length)
  if (n < 2) return 1
  const ms = mean(rs.slice(0, n))
  const mb = mean(rb.slice(0, n))
  let covariance = 0
  let variance = 0
  for (let i = 0; i < n; i++) {
    covariance += (rs[i] - ms) * (rb[i] - mb)
    variance += (rb[i] - mb) ** 2
  }
  return variance === 0 ? 1 : covariance / variance
}

/** Pearson correlation of aligned daily returns, undefined for insufficient or constant series. */
export function returnCorrelation(a: readonly number[], b: readonly number[]): number | undefined {
  const returnsA = dailyReturns(a)
  const returnsB = dailyReturns(b)
  const n = Math.min(returnsA.length, returnsB.length)
  if (n < 2) return undefined

  const alignedA = returnsA.slice(0, n)
  const alignedB = returnsB.slice(0, n)
  const meanA = mean(alignedA)
  const meanB = mean(alignedB)
  let covariance = 0
  let varianceA = 0
  let varianceB = 0
  for (let i = 0; i < n; i++) {
    const deltaA = alignedA[i] - meanA
    const deltaB = alignedB[i] - meanB
    covariance += deltaA * deltaB
    varianceA += deltaA ** 2
    varianceB += deltaB ** 2
  }
  if (varianceA === 0 || varianceB === 0) return undefined
  return Math.max(-1, Math.min(1, covariance / Math.sqrt(varianceA * varianceB)))
}
