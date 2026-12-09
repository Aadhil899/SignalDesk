import 'server-only'
import { CACHE_TTL_MS, INPUT_LIMITS, REQUEST_TIMEOUT_MS } from '@/lib/config'
import { parseNewsRss } from '@/lib/data/rss'
import { TtlCache } from '@/lib/server/cache'
import type { NewsItem } from '@/lib/security/manipulation'

const cache = new TtlCache<NewsItem[]>(CACHE_TTL_MS.news)

async function loadNews(query: string): Promise<NewsItem[]> {
  const params = new URLSearchParams({ q: query, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' })
  const response = await fetch(`https://news.google.com/rss/search?${params}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (research-desk)' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`News provider returned ${response.status}`)
  return parseNewsRss(await response.text(), INPUT_LIMITS.newsItemsPerQuery)
}

/** Recent Indian-edition news headlines for a query. */
export function searchNews(query: string, days = 14): Promise<NewsItem[]> {
  const fullQuery = `${query} when:${days}d`
  return cache.getOrLoad(fullQuery, () => loadNews(fullQuery))
}
