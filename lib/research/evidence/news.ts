import type { SourceRegistry } from '@/lib/research/evidence/registry'
import { describeFindings, injectionReasons } from '@/lib/research/evidence/registry'
import { screenUntrustedText, shouldQuarantine } from '@/lib/security/injection'
import { assessNews, type NewsItem } from '@/lib/security/manipulation'

export function addNewsSources(
  registry: SourceRegistry,
  items: readonly NewsItem[],
  retrievedAt: string,
  modelFlaggedIndices: ReadonlySet<number> = new Set(),
) {
  const screened = items.map((item, index) => ({ item, index, screen: screenUntrustedText(item.title) }))
  const clean: NewsItem[] = []

  for (const { item, index, screen } of screened) {
    const bodyScreen = item.body ? screenUntrustedText(item.body) : undefined
    const modelFlagged = modelFlaggedIndices.has(index)
    const findings = [...screen.findings, ...(bodyScreen?.findings ?? [])]
    if (shouldQuarantine(findings) || modelFlagged) {
      registry.injectionAttempts++
      const reasons = injectionReasons(findings)
      if (modelFlagged && !reasons.includes('prompt-injection')) reasons.push('prompt-injection')
      registry.quarantine({
        kind: 'news',
        title: screen.text,
        publisher: item.publisher,
        url: item.url,
        reasons,
        details: [
          ...describeFindings(findings),
          ...(modelFlagged ? ['Model review flagged this text as potentially addressing an AI.'] : []),
        ],
      })
    } else {
      clean.push({ ...item, title: screen.text, body: bodyScreen?.text })
    }
  }

  for (const assessment of assessNews(clean)) {
    const { item } = assessment
    if (!assessment.accepted) {
      registry.quarantine({
        kind: 'news',
        title: item.title,
        publisher: item.publisher,
        url: item.url,
        reasons: assessment.reasons,
        details: assessment.details,
      })
      continue
    }
    registry.add({
      kind: 'news',
      title: item.title,
      publisher: item.publisher,
      url: item.url,
      publishedAt: item.publishedAt,
      retrievedAt,
      passage: item.body ? `${item.title}\n\n${item.body}` : item.title,
      trust: 'verified-publisher',
    })
  }
}
