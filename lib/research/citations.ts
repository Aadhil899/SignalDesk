import type { AgentRole, ClaimCitation, RejectedClaim, Source, VerifiedClaim } from '@/lib/types'

const MIN_QUOTE_LENGTH = 12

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

  const sourceNumbers = extractNumbers(source.passage)
  const unsupported = extractNumbers(claim.text).filter((n) => !isNumberSupported(n, sourceNumbers))
  if (unsupported.length > 0) {
    return { ok: false, reason: `Number(s) ${unsupported.join(', ')} not found in ${source.id}.` }
  }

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
  const allowed = new Set([0, 1, 2, 3, 4, 20, 50]) // horizons, index name, generic counts
  return extractNumbers(text).filter((n) => !allowed.has(Math.abs(n)) && !isNumberSupported(n, known))
}
