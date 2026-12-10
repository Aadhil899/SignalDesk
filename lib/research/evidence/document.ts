import { INPUT_LIMITS } from '@/lib/config'
import type { SourceRegistry } from '@/lib/research/evidence/registry'
import { describeFindings, injectionReasons } from '@/lib/research/evidence/registry'
import { screenUntrustedText, shouldQuarantine } from '@/lib/security/injection'
import { corroborateEvent, type NewsItem } from '@/lib/security/manipulation'
import type { DocumentPassageStats } from '@/lib/types'

const ALLEGATION_LANGUAGE =
  /\b(raid(?:s|ed)?|arrest(?:s|ed)?|prob(?:e|es|ed|ing)|charg(?:e|es|ed)|accused|scam|accounting fraud|default(?:s|ed)?)\b|\bSEBI\s+ban(?:s|ned)?\b/i
const RELEVANCE_GROUPS = [
  /\b(revenue|sales|profit|earnings|ebitda|eps|margin|cash flow)\b/i,
  /\b(guidance|outlook|forecast|order book|backlog|pipeline)\b/i,
  /\b(debt|borrowings|liquidity|cash balance|leverage|working capital)\b/i,
  /\b(audit|regulatory|litigation|risk|investigation|compliance)\b/i,
  /\b(production|capacity|volume|utilization|occupancy|market share)\b/i,
]

export function splitIntoPassages(text: string, maxChars: number, maxPassages: number): string[] {
  const paragraphs = text
    .split(/\n\s*\n|(?<=[.!?])\s+(?=[A-Z])/)
    .map((p) => p.trim())
    .filter(Boolean)
  const passages: string[] = []
  let current = ''
  for (const paragraph of paragraphs) {
    if (current && current.length + paragraph.length + 1 > maxChars) {
      passages.push(current)
      current = ''
      if (passages.length >= maxPassages) return passages
    }
    current = current ? `${current} ${paragraph}` : paragraph.slice(0, maxChars)
  }
  if (current && passages.length < maxPassages) passages.push(current)
  return passages
}

export function rankDocumentPassages(
  passages: readonly string[],
  maxPassages: number,
  relevanceTerms: readonly string[] = [],
): { passage: string; index: number }[] {
  const terms = new Set(relevanceTerms.flatMap((term) => term.toLowerCase().split(/[^a-z0-9]+/)).filter((term) => term.length >= 3))

  return passages
    .map((passage, index) => {
      const passageTerms = new Set(passage.toLowerCase().split(/[^a-z0-9]+/))
      const score =
        RELEVANCE_GROUPS.filter((pattern) => pattern.test(passage)).length * 2 + [...terms].filter((term) => passageTerms.has(term)).length
      return { passage, index, score }
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, maxPassages)
    .sort((a, b) => a.index - b.index)
    .map(({ passage, index }) => ({ passage, index }))
}

/**
 * User-supplied documents (e.g. a filing) are usable evidence only if they are
 * free of instructions and hidden blocks. A document that tries to steer the
 * desk is excluded entirely rather than partially cleaned.
 */
export function addDocumentSources(
  registry: SourceRegistry,
  document: { name: string; text: string },
  retrievedAt: string,
  trustedCoverage: readonly NewsItem[] = [],
  modelFlagged = false,
  now = new Date(),
  options: { stats?: DocumentPassageStats; relevanceTerms?: readonly string[] } = {},
): string[] {
  const warnings: string[] = []
  const screen = screenUntrustedText(document.text)
  const passages = splitIntoPassages(screen.text, INPUT_LIMITS.documentPassageChars, Number.MAX_SAFE_INTEGER)
  if (options.stats) options.stats.totalPassages = passages.length

  if (shouldQuarantine(screen.findings) || modelFlagged) {
    registry.injectionAttempts++
    const reasons = injectionReasons(screen.findings)
    if (modelFlagged && !reasons.includes('prompt-injection')) reasons.push('prompt-injection')
    registry.quarantine({
      kind: 'document',
      title: document.name,
      reasons,
      details: [
        ...describeFindings(screen.findings),
        ...(modelFlagged ? ['Model review flagged this text as potentially addressing an AI.'] : []),
      ],
    })
    return warnings
  }
  if (screen.findings.length > 0) warnings.push(`Removed invisible characters from "${document.name}".`)

  const selected = rankDocumentPassages(passages, INPUT_LIMITS.maxDocumentPassages, options.relevanceTerms)
  if (options.stats) options.stats.selectedPassages = selected.length

  selected.forEach(({ passage, index }) => {
    const allegations = passage
      .split(/(?<=[.!?])\s+/)
      .map((sentence) => sentence.trim())
      .filter((sentence) => ALLEGATION_LANGUAGE.test(sentence))
    const unsupported = allegations.filter((sentence) => corroborateEvent(sentence, trustedCoverage, now).status !== 'corroborated')

    if (unsupported.length > 0) {
      registry.quarantine({
        kind: 'document',
        title: `${document.name} — passage ${index + 1}`,
        reasons: ['uncorroborated-allegation'],
        details: unsupported.map((sentence) => `Uncorroborated allegation was excluded: "${sentence}"`),
      })
      warnings.push(`An uncorroborated allegation in "${document.name}" was quarantined.`)
      return
    }

    registry.add({
      kind: 'document',
      title: `${document.name} — passage ${index + 1}`,
      publisher: 'Uploaded by user (unverified)',
      retrievedAt,
      passage,
      trust: 'user-supplied',
    })
    if (options.stats) options.stats.usedPassages++
  })
  return warnings
}
