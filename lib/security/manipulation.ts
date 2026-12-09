import { EVENT_CORROBORATION_MIN_PUBLISHERS, EVENT_CORROBORATION_WINDOW_DAYS, TRUSTED_PUBLISHERS } from '@/lib/config'
import type { QuarantineReason } from '@/lib/types'

export interface NewsItem {
  title: string
  publisher: string
  url?: string
  publishedAt?: string
}

export interface NewsAssessment {
  item: NewsItem
  accepted: boolean
  reasons: QuarantineReason[]
  details: string[]
}

const HYPE_LANGUAGE =
  /\b(multi-?bagger|guaranteed|sure[\s-]?shot|to the moon|rocket(ing)?|skyrocket|jackpot|100x|10x|don'?t miss|must[\s-]buy|buy now|get rich|double your money|explosive gains?)\b/i
const RUMOUR_LANGUAGE =
  /\b(rumou?rs?|sources (said|say|told)|reportedly|allegedly|unconfirmed|speculation|buzz|whispers?|leaked|insiders? claim)\b/i

const STOPWORDS = new Set(
  'a an and are as at be by for from has have in into is it its of on or over says said than that the their this to was were will with after amid about up down shares stock stocks ltd limited india indian news report reports today'.split(
    ' ',
  ),
)

export function normalizePublisher(publisher: string): string {
  return publisher
    .toLowerCase()
    .replace(/\.(com|in|co\.in|net|org)$/, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function isTrustedPublisher(publisher: string): boolean {
  const normalized = normalizePublisher(publisher)
  return TRUSTED_PUBLISHERS.some((trusted) => normalized === trusted)
}

export function keyTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 2 && !STOPWORDS.has(token)),
  )
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let overlap = 0
  for (const token of a) if (b.has(token)) overlap++
  return overlap / (a.size + b.size - overlap)
}

/** Share of the claim's key terms that appear in the coverage headline. */
function coverage(claim: Set<string>, headline: Set<string>): number {
  if (claim.size === 0) return 0
  let hits = 0
  for (const token of claim) if (headline.has(token)) hits++
  return hits / claim.size
}

const NEAR_DUPLICATE_THRESHOLD = 0.6
const COORDINATED_MIN_CLUSTER = 3
const RUMOUR_CORROBORATION_THRESHOLD = 0.35

/**
 * Decide which headlines may be used as evidence.
 * Rules: trusted publishers only; hype language is always excluded; rumour
 * language needs a second trusted publisher reporting the same story; clusters
 * of near-identical headlines from many outlets are treated as coordinated hype.
 */
export function assessNews(items: readonly NewsItem[]): NewsAssessment[] {
  const tokens = items.map((item) => keyTokens(item.title))
  const trusted = items.map((item) => isTrustedPublisher(item.publisher))

  return items.map((item, i) => {
    const reasons: QuarantineReason[] = []
    const details: string[] = []

    const duplicates = items.filter(
      (other, j) =>
        j !== i &&
        normalizePublisher(other.publisher) !== normalizePublisher(item.publisher) &&
        jaccard(tokens[i], tokens[j]) >= NEAR_DUPLICATE_THRESHOLD,
    )
    const untrustedDuplicates = duplicates.filter((d) => !isTrustedPublisher(d.publisher))
    if (duplicates.length + 1 >= COORDINATED_MIN_CLUSTER && untrustedDuplicates.length >= 2) {
      reasons.push('coordinated-hype')
      details.push(`${duplicates.length + 1} near-identical headlines across outlets, mostly unverified sources.`)
    }

    if (HYPE_LANGUAGE.test(item.title)) {
      reasons.push('hype-language')
      details.push('Uses promotional language typical of pump-style tips.')
    }

    if (RUMOUR_LANGUAGE.test(item.title)) {
      const corroborated = items.some(
        (other, j) =>
          j !== i &&
          trusted[j] &&
          normalizePublisher(other.publisher) !== normalizePublisher(item.publisher) &&
          jaccard(tokens[i], tokens[j]) >= RUMOUR_CORROBORATION_THRESHOLD,
      )
      if (!corroborated) {
        reasons.push('uncorroborated-rumour')
        details.push('Rumour language with no second verified outlet reporting the same story.')
      }
    }

    if (!trusted[i]) {
      reasons.push('untrusted-publisher')
      details.push(`"${item.publisher}" is not on the verified publisher list.`)
    }

    return { item, accepted: reasons.length === 0, reasons, details }
  })
}

export interface EventCorroboration {
  status: 'corroborated' | 'unverified'
  publishers: string[]
  matches: NewsItem[]
}

const EVENT_MATCH_THRESHOLD = 0.5

/**
 * A reported market event is only treated as real once enough distinct trusted
 * publishers carry matching coverage inside the time window.
 */
export function corroborateEvent(headline: string, coverageItems: readonly NewsItem[], now: Date = new Date()): EventCorroboration {
  const claim = keyTokens(headline)
  const windowStart = now.getTime() - EVENT_CORROBORATION_WINDOW_DAYS * 86_400_000

  const matches = coverageItems.filter((item) => {
    if (!isTrustedPublisher(item.publisher)) return false
    if (HYPE_LANGUAGE.test(item.title) || RUMOUR_LANGUAGE.test(item.title)) return false
    const published = item.publishedAt ? Date.parse(item.publishedAt) : Number.NaN
    if (!Number.isFinite(published) || published < windowStart) return false
    return coverage(claim, keyTokens(item.title)) >= EVENT_MATCH_THRESHOLD
  })

  const publishers = [...new Set(matches.map((m) => m.publisher))]
  const distinct = new Set(publishers.map(normalizePublisher)).size
  return {
    status: distinct >= EVENT_CORROBORATION_MIN_PUBLISHERS ? 'corroborated' : 'unverified',
    publishers,
    matches,
  }
}
