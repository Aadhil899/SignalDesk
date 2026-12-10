import { EVENT_CORROBORATION_MIN_PUBLISHERS, EVENT_CORROBORATION_WINDOW_DAYS, TRUSTED_PUBLISHERS } from '@/lib/config'
import type { QuarantineReason } from '@/lib/types'

export interface NewsItem {
  title: string
  publisher: string
  url?: string
  publisherUrl?: string
  publishedAt?: string
  body?: string
  officialSource?: boolean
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
      .filter((token) => (token.length > 2 || /^\d+$/.test(token)) && !STOPWORDS.has(token)),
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

function eventCoverage(claim: string, headline: string): number {
  const words = (text: string) => new Set([...keyTokens(text)].filter((token) => !/^\d+$/.test(token)))
  return coverage(words(claim), words(headline))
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
  const trusted = items.map((item) => item.officialSource === true || isTrustedPublisher(item.publisher))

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
  status: 'corroborated' | 'unverified' | 'contradicted'
  publishers: string[]
  matches: NewsItem[]
  contradictions: NewsItem[]
}

const EVENT_MATCH_THRESHOLD = 0.5
const RATE_ACTIONS = [
  { action: 'raise', pattern: /\b(raise|raises|raised|raising|hike|hikes|hiked|hiking|increase|increases|increased|increasing)\b/i },
  { action: 'cut', pattern: /\b(cut|cuts|cutting|lower|lowers|lowered|lowering|reduce|reduces|reduced|reducing)\b/i },
  { action: 'hold', pattern: /\b(hold|holds|held|keeping|keeps|kept|maintain|maintains|maintained|unchanged|no change)\b/i },
  { action: 'allegation', pattern: /\b(accuse|accuses|accused|allege|alleges|alleged|allegation|allegations)\b/i },
  {
    action: 'denial',
    pattern: /\b(deny|denies|denied|refute|refutes|refuted|false|baseless|clarify|clarifies|clarified|reject|rejects|rejected)\b/i,
  },
] as const
const DENIAL_WORDS =
  /\b(deny|denies|denied|refute|refutes|refuted|false|baseless|clarify|clarifies|clarified|reject|rejects|rejected|no)\b/i
const NUMBER_WITH_UNIT = /(\d+(?:\.\d+)?)\s*(basis\s*points?|bps|percentage points?|percent(?:age)?|%)?/gi

function actionGroup(text: string): (typeof RATE_ACTIONS)[number]['action'] | undefined {
  return RATE_ACTIONS.find(({ pattern }) => pattern.test(text))?.action
}

function numericFacts(text: string): number[] {
  return [...text.matchAll(NUMBER_WITH_UNIT)].map((match) => {
    const value = Number(match[1])
    const unit = match[2]?.toLowerCase() ?? ''
    return /^(basis\s*points?|bps)$/.test(unit) ? value / 100 : value
  })
}

function sameNumbers(claim: string, headline: string): boolean {
  const claimNumbers = numericFacts(claim).sort((a, b) => a - b)
  const headlineNumbers = numericFacts(headline).sort((a, b) => a - b)
  return claimNumbers.length === headlineNumbers.length && claimNumbers.every((value, index) => value === headlineNumbers[index])
}

export function contradictsHeadlineBody(headline: string, body: string): boolean {
  const headlineTokens = keyTokens(headline)
  const bodyTokens = keyTokens(body)
  if (coverage(headlineTokens, bodyTokens) < 0.35) return false

  const headlineAction = actionGroup(headline)
  const bodyAction = actionGroup(body)
  const actionConflict = headlineAction !== undefined && bodyAction !== undefined && headlineAction !== bodyAction
  const headlineNumbers = numericFacts(headline)
  const bodyNumbers = numericFacts(body)
  const numberConflict = headlineNumbers.length > 0 && bodyNumbers.length > 0 && !sameNumbers(headline, body)
  const explicitDenial = DENIAL_WORDS.test(body) && !(headlineAction === 'hold' && /\bno change\b/i.test(body))
  return actionConflict || numberConflict || explicitDenial
}

function hasContradictoryMeaning(claim: string, headline: string): boolean {
  const claimAction = actionGroup(claim)
  const headlineAction = actionGroup(headline)
  const actionConflict = claimAction !== undefined && headlineAction !== undefined && claimAction !== headlineAction
  const numberConflict = !sameNumbers(claim, headline)
  const explicitDenial = DENIAL_WORDS.test(headline) && !(claimAction === 'hold' && /\bno change\b/i.test(headline))
  return actionConflict || numberConflict || explicitDenial
}

function matchesMeaning(claim: string, headline: string): boolean {
  const claimAction = actionGroup(claim)
  const headlineAction = actionGroup(headline)
  return (
    (claimAction === undefined || claimAction === headlineAction) &&
    sameNumbers(claim, headline) &&
    !hasContradictoryMeaning(claim, headline)
  )
}

/**
 * A reported market event is only treated as real once enough distinct trusted
 * publishers carry matching coverage inside the time window.
 */
export function corroborateEvent(headline: string, coverageItems: readonly NewsItem[], now: Date = new Date()): EventCorroboration {
  const windowStart = now.getTime() - EVENT_CORROBORATION_WINDOW_DAYS * 86_400_000

  const eligible = coverageItems.filter((item) => {
    if (!isTrustedPublisher(item.publisher)) return false
    if (HYPE_LANGUAGE.test(item.title) || RUMOUR_LANGUAGE.test(item.title)) return false
    const published = item.publishedAt ? Date.parse(item.publishedAt) : Number.NaN
    if (!Number.isFinite(published) || published < windowStart) return false
    return eventCoverage(headline, item.title) >= EVENT_MATCH_THRESHOLD
  })
  const matches = eligible.filter((item) => matchesMeaning(headline, item.title))
  const contradictions = eligible.filter((item) => hasContradictoryMeaning(headline, item.title))

  const publishers = [...new Set(matches.map((m) => m.publisher))]
  const distinct = new Set(publishers.map(normalizePublisher)).size
  return {
    status: contradictions.length > 0 ? 'contradicted' : distinct >= EVENT_CORROBORATION_MIN_PUBLISHERS ? 'corroborated' : 'unverified',
    publishers,
    matches,
    contradictions,
  }
}
