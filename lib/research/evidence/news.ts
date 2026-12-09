import type { SourceRegistry } from '@/lib/research/evidence/registry'
import { describeFindings, injectionReasons } from '@/lib/research/evidence/registry'
import { screenUntrustedText, shouldQuarantine } from '@/lib/security/injection'
import { assessNews, type NewsItem } from '@/lib/security/manipulation'

export function addNewsSources(registry: SourceRegistry, items: readonly NewsItem[], retrievedAt: string) {
  const screened = items.map((item) => ({ item, screen: screenUntrustedText(item.title) }))
  const clean: NewsItem[] = []

  for (const { item, screen } of screened) {
    if (shouldQuarantine(screen.findings)) {
      registry.injectionAttempts++
      registry.quarantine({
        kind: 'news',
        title: screen.text,
        publisher: item.publisher,
        url: item.url,
        reasons: injectionReasons(screen.findings),
        details: describeFindings(screen.findings),
      })
    } else {
      clean.push({ ...item, title: screen.text })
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
      passage: item.title,
      trust: 'verified-publisher',
    })
  }
}
