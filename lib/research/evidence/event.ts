import type { SourceRegistry } from '@/lib/research/evidence/registry'
import { describeFindings, injectionReasons } from '@/lib/research/evidence/registry'
import { screenUntrustedText, shouldQuarantine } from '@/lib/security/injection'
import { corroborateEvent, type NewsItem } from '@/lib/security/manipulation'
import type { EventVerification } from '@/lib/types'

/** Reported market events enter evidence only via the trusted coverage that confirms them. */
export function addEventEvidence(
  registry: SourceRegistry,
  headline: string,
  coverage: readonly NewsItem[],
  retrievedAt: string,
  modelFlagged = false,
  now = new Date(),
): EventVerification {
  const screen = screenUntrustedText(headline)
  if (shouldQuarantine(screen.findings) || modelFlagged) {
    registry.injectionAttempts++
    const reasons = injectionReasons(screen.findings)
    if (modelFlagged && !reasons.includes('prompt-injection')) reasons.push('prompt-injection')
    registry.quarantine({
      kind: 'event',
      title: screen.text,
      reasons,
      details: [
        ...describeFindings(screen.findings),
        ...(modelFlagged ? ['Model review flagged this text as potentially addressing an AI.'] : []),
      ],
    })
    return {
      headline: screen.text,
      status: 'unverified',
      corroboratingPublishers: [],
      explanation: 'The reported event contained instructions aimed at the AI, so it was discarded.',
    }
  }

  const result = corroborateEvent(screen.text, coverage, now)
  if (result.status !== 'corroborated') {
    const contradicted = result.status === 'contradicted'
    registry.quarantine({
      kind: 'event',
      title: screen.text,
      reasons: ['uncorroborated-event'],
      details: [
        contradicted
          ? `Conflicting coverage from ${[...new Set(result.contradictions.map((item) => item.publisher))].join(', ')} contradicts the reported event.`
          : result.publishers.length === 0
            ? 'No verified publisher has reported this in the last 7 days.'
            : `Only ${result.publishers.join(', ')} reported it; at least 2 verified publishers are required.`,
      ],
    })
    return {
      headline: screen.text,
      status: result.status,
      corroboratingPublishers: result.publishers,
      explanation: contradicted
        ? 'Trusted coverage contradicts the reported event. It was kept out of the research and cannot affect the forecast or portfolio.'
        : 'Not confirmed by independent, verified outlets. It was kept out of the research and cannot affect the forecast or portfolio.',
    }
  }

  for (const match of result.matches) {
    registry.add({
      kind: 'event-coverage',
      title: match.title,
      publisher: match.publisher,
      url: match.url,
      publishedAt: match.publishedAt,
      retrievedAt,
      passage: match.title,
      trust: 'verified-publisher',
    })
  }
  return {
    headline: screen.text,
    status: 'corroborated',
    corroboratingPublishers: result.publishers,
    explanation: `Confirmed by ${result.publishers.length} verified outlets. Their coverage was added as evidence for the analysts.`,
  }
}
