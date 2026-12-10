import 'server-only'
import { CACHE_TTL_MS, INPUT_LIMITS, REQUEST_TIMEOUT_MS } from '@/lib/config'
import { parseNewsRss } from '@/lib/data/rss'
import { TtlCache } from '@/lib/server/cache'
import type { NewsItem } from '@/lib/security/manipulation'

const cache = new TtlCache<NewsItem[]>(CACHE_TTL_MS.news)
const OFFICIAL_RELEASES = [
  { host: 'rbi.org.in', publisher: 'Reserve Bank of India' },
  { host: 'sebi.gov.in', publisher: 'Securities and Exchange Board of India' },
  { host: 'nseindia.com', publisher: 'National Stock Exchange of India' },
  { host: 'bseindia.com', publisher: 'BSE India' },
] as const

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

function officialPublisher(url: string | undefined) {
  if (!url) return undefined
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/\.$/, '')
    return OFFICIAL_RELEASES.find(({ host }) => hostname === host || hostname.endsWith(`.${host}`))
  } catch {
    return undefined
  }
}

/** Search indexed RBI, SEBI, NSE and BSE releases; only official publisher URLs are retained. */
export function searchOfficialReleases(companyName: string, symbol: string, days = 30): Promise<NewsItem[]> {
  const domains = OFFICIAL_RELEASES.map(({ host }) => `site:${host}`).join(' OR ')
  const query = `("${companyName}" OR ${symbol}) (${domains}) when:${days}d`
  return cache.getOrLoad(query, async () => {
    const items = await loadNews(query)
    return items.flatMap((item) => {
      const publisher = officialPublisher(item.publisherUrl)
      return publisher ? [{ ...item, publisher: `${publisher.publisher} (official website)`, officialSource: true }] : []
    })
  })
}
