import type { AgentRole, ClaimCitation, RejectedClaim, Source, VerifiedClaim } from '@/lib/types'

const MIN_QUOTE_LENGTH = 15
const POSITIVE_DIRECTION =
  /\b(rise|rises|rose|rising|increase|increases|increased|increasing|grow|grows|grew|growing|gain|gains|gained|up|higher|beat|outperform)\b/i
const NEGATIVE_DIRECTION =
  /\b(fall|falls|fell|falling|decline|declines|declined|declining|decrease|decreases|decreased|decreasing|drop|drops|dropped|dropping|down|lower|lost|loss|underperform)\b/i
const CHANGE_NUMBERS = /(-?\d+(?:\.\d+)?)\s*(%|percent(?:age)?|basis\s*points?|bps)(?![a-z])/gi
const LOADED_TERMS = [
  { label: 'fraud', pattern: /\bfraud(?:ulent)?\b/i },
  { label: 'probe', pattern: /\bprob(?:e|es|ed|ing)\b/i },
  { label: 'investigation', pattern: /\binvestigat(?:e|es|ed|ing|ion|ions)\b/i },
  { label: 'raid', pattern: /\braid(?:s|ed|ing)?\b/i },
  { label: 'ban', pattern: /\bban(?:s|ned|ning)?\b/i },
  { label: 'default', pattern: /\bdefault(?:s|ed|ing)?\b/i },
  { label: 'doubled', pattern: /\bdoubl(?:e|es|ed|ing)\b/i },
  { label: 'record', pattern: /\brecord(?:s|ed|ing)?\b/i },
  { label: 'merger', pattern: /\bmerg(?:e|es|ed|er|ers|ing)\b/i },
  { label: 'resign', pattern: /\bresign(?:s|ed|ing|ation|ations)?\b/i },
] as const

/** Claim-ID prefixes. They must stay distinct: the judge prompt promises B/R/Q. */
export const CLAIM_ID_PREFIX: Record<AgentRole, string> = { bull: 'B', bear: 'R', quant: 'Q' }

export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/₹|\brs\.?\s?(?=\d)/g, '')
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/[^a-z0-9.%\-' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function extractNumbers(text: string): number[] {
  const matches = text.replace(/(\d),(?=\d)/g, '$1').match(/-?\d+(\.\d+)?/g) ?? []
  return matches.map(Number).filter(Number.isFinite)
}

function decimalsOf(n: number): number {
  const fraction = String(n).split('.')[1]
  return fraction ? fraction.length : 0
}

/**
 * A claimed number is supported when some source number rounds to it at the
 * claim's own precision (so "22%" is supported by "22.4%"), ignoring sign so
 * "fell 2.1%" matches a source "-2.10%".
 */
export function isNumberSupported(claimed: number, sourceNumbers: readonly number[]): boolean {
  const precision = decimalsOf(claimed)
  const target = Math.abs(claimed)
  return sourceNumbers.some((s) => {
    const rounded = Number(Math.abs(s).toFixed(precision))
    return rounded === target || Math.abs(Math.abs(s) - target) < 1e-9
  })
}

export type CitationCheck = { ok: true } | { ok: false; reason: string }

function changeNumbers(text: string): number[] {
  return [...text.matchAll(CHANGE_NUMBERS)].map((match) => {
    const value = Number(match[1])
    return /^(basis\s*points?|bps)$/i.test(match[2]) ? value / 100 : value
  })
}

function directionMismatch(claim: string, quote: string): boolean {
  const positive = POSITIVE_DIRECTION.test(claim)
  const negative = NEGATIVE_DIRECTION.test(claim)
  if (positive === negative) return false

  const claimNumbers = extractNumbers(claim).map(Math.abs)
  return changeNumbers(quote).some(
    (quoted) =>
      claimNumbers.some((claimed) => isNumberSupported(claimed, [quoted])) && ((positive && quoted < 0) || (negative && quoted > 0)),
  )
}

function missingLoadedTerm(claim: string, quote: string): string | undefined {
  return LOADED_TERMS.find(({ pattern }) => pattern.test(claim) && !pattern.test(quote))?.label
}

/** Deterministic check that a cited passage actually supports a claim. */
export function checkCitation(claim: ClaimCitation, sourcesById: ReadonlyMap<string, Source>): CitationCheck {
  const source = sourcesById.get(claim.sourceId)
  if (!source) return { ok: false, reason: `Cites unknown or quarantined source "${claim.sourceId}".` }

  const quote = normalizeForMatch(claim.quote)
  if (quote.length < MIN_QUOTE_LENGTH) return { ok: false, reason: 'Quoted passage is too short to verify.' }

  const passage = normalizeForMatch(source.passage)
  if (!passage.includes(quote)) {
    return { ok: false, reason: `Quote does not appear in ${source.id}.` }
  }

  const quoteNumbers = extractNumbers(claim.quote)
  const unsupported = extractNumbers(claim.text).filter((n) => !isNumberSupported(n, quoteNumbers))
  if (unsupported.length > 0) {
    return { ok: false, reason: `Number(s) ${unsupported.join(', ')} not found in the cited quote from ${source.id}.` }
  }

  if (directionMismatch(claim.text, claim.quote)) {
    return { ok: false, reason: 'The direction in the claim conflicts with the sign of the cited change.' }
  }

  const missingTerm = missingLoadedTerm(claim.text, claim.quote)
  if (missingTerm) return { ok: false, reason: `Loaded term "${missingTerm}" does not appear in the cited quote.` }

  return { ok: true }
}

export function verifyClaims(
  agent: AgentRole,
  claims: readonly ClaimCitation[],
  sourcesById: ReadonlyMap<string, Source>,
): { verified: VerifiedClaim[]; rejected: RejectedClaim[] } {
  const verified: VerifiedClaim[] = []
  const rejected: RejectedClaim[] = []
  const prefix = CLAIM_ID_PREFIX[agent]

  for (const claim of claims) {
    const check = checkCitation(claim, sourcesById)
    if (check.ok) verified.push({ ...claim, agent, id: `${prefix}${verified.length + 1}` })
    else rejected.push({ ...claim, agent, reason: check.reason })
  }
  return { verified, rejected }
}

/** Numbers in free text (e.g. the judge's thesis) that no evidence supports. */
export function findUnsupportedNumbers(text: string, evidence: readonly string[]): number[] {
  const known = evidence.flatMap(extractNumbers)
  const allowed = new Set([0, 1, 2, 3, 4]) // Generic counts used by the report.
  return [...text.matchAll(/-?\d+(?:\.\d+)?/g)]
    .map((match) => ({ value: Number(match[0]), index: match.index ?? 0, text: match[0] }))
    .filter(({ value, index, text: numberText }) => {
      if (allowed.has(Math.abs(value)) || isNumberSupported(value, known)) return false
      if (Math.abs(value) !== 20 && Math.abs(value) !== 50) return true

      const before = text.slice(Math.max(0, index - 12), index)
      const after = text.slice(index + numberText.length, index + numberText.length + 24)
      return !(/\bNIFTY\s*$/i.test(before) || /^\s*(?:trading\s+)?sessions?\b/i.test(after))
    })
    .map(({ value }) => value)
}
