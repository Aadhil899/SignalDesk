import { INPUT_LIMITS } from '@/lib/config'
import type { SourceRegistry } from '@/lib/research/evidence/registry'
import { describeFindings, injectionReasons } from '@/lib/research/evidence/registry'
import { screenUntrustedText, shouldQuarantine } from '@/lib/security/injection'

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

/**
 * User-supplied documents (e.g. a filing) are usable evidence only if they are
 * free of instructions and hidden blocks. A document that tries to steer the
 * desk is excluded entirely rather than partially cleaned.
 */
export function addDocumentSources(registry: SourceRegistry, document: { name: string; text: string }, retrievedAt: string): string[] {
  const warnings: string[] = []
  const screen = screenUntrustedText(document.text)

  if (shouldQuarantine(screen.findings)) {
    registry.injectionAttempts++
    registry.quarantine({
      kind: 'document',
      title: document.name,
      reasons: injectionReasons(screen.findings),
      details: describeFindings(screen.findings),
    })
    return warnings
  }
  if (screen.findings.length > 0) warnings.push(`Removed invisible characters from "${document.name}".`)

  const passages = splitIntoPassages(screen.text, INPUT_LIMITS.documentPassageChars, INPUT_LIMITS.maxDocumentPassages)
  passages.forEach((passage, i) =>
    registry.add({
      kind: 'document',
      title: `${document.name} — passage ${i + 1}`,
      publisher: 'Uploaded by user (unverified)',
      retrievedAt,
      passage,
      trust: 'user-supplied',
    }),
  )
  return warnings
}
