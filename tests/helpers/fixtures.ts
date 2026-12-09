import type { DailySeries } from '@/lib/data/market'

/** Deterministic daily series with a gentle trend and wobble, one point per calendar day. */
export function makeSeries(symbol: string, start: number, drift = 0.0004, wobble = 0.01, length = 260): DailySeries {
  const first = Date.UTC(2025, 11, 1)
  const points = Array.from({ length }, (_, i) => ({
    date: new Date(first + i * 86_400_000).toISOString().slice(0, 10),
    close: start * (1 + drift) ** i * (1 + wobble * Math.sin(i / 3)),
  }))
  const closes = points.map((p) => p.close)
  return {
    symbol,
    currency: 'INR',
    points,
    lastPrice: closes.at(-1) ?? start,
    marketTime: '2026-12-09T09:30:00.000Z',
    fiftyTwoWeekHigh: Math.max(...closes),
    fiftyTwoWeekLow: Math.min(...closes),
    fetchedAt: '2026-12-09T09:31:00.000Z',
    sourceUrl: `https://finance.yahoo.com/quote/${symbol}`,
  }
}

export function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}
