import type { NewsItem } from '@/lib/security/manipulation'

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
}

export function decodeEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
}

function tag(block: string, name: string): string | undefined {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block)
  return match ? decodeEntities(match[1]).trim() : undefined
}

function sourceUrl(block: string): string | undefined {
  const source = /<source\b([^>]*)>/i.exec(block)
  const match = source && /\burl=(["'])(.*?)\1/i.exec(source[1])
  if (!match) return undefined

  try {
    const url = new URL(decodeEntities(match[2]))
    return url.protocol === 'https:' ? url.toString() : undefined
  } catch {
    return undefined
  }
}

/** Parses a Google News RSS feed. Headlines carry a " - Publisher" suffix that is stripped. */
export function parseNewsRss(xml: string, maxItems: number): NewsItem[] {
  const items: NewsItem[] = []
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    if (items.length >= maxItems) break
    const block = match[1]
    const rawTitle = tag(block, 'title')
    if (!rawTitle) continue
    const publisher = tag(block, 'source') ?? rawTitle.split(' - ').at(-1) ?? 'Unknown'
    const suffix = ` - ${publisher}`
    const title = rawTitle.endsWith(suffix) ? rawTitle.slice(0, -suffix.length) : rawTitle
    const pubDate = tag(block, 'pubDate')
    const parsedDate = pubDate ? Date.parse(pubDate) : Number.NaN
    const link = tag(block, 'link')

    const publisherUrl = sourceUrl(block)
    items.push({
      title,
      publisher,
      url: link?.startsWith('https://') ? link : undefined,
      ...(publisherUrl ? { publisherUrl } : {}),
      publishedAt: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : undefined,
    })
  }
  return items
}
