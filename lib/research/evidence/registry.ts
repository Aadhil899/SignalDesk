import { isInjectionFinding, type screenUntrustedText } from '@/lib/security/injection'
import type { QuarantinedItem, QuarantineReason, Source } from '@/lib/types'

/** Allocates sequential, human-readable IDs so citations read "S1", "S2"… */
export class SourceRegistry {
  private readonly sources: Source[] = []
  private quarantineCount = 0
  readonly quarantined: QuarantinedItem[] = []
  injectionAttempts = 0

  add(source: Omit<Source, 'id'>): Source {
    const withId = { ...source, id: `S${this.sources.length + 1}` }
    this.sources.push(withId)
    return withId
  }

  quarantine(item: Omit<QuarantinedItem, 'id'>) {
    this.quarantined.push({ ...item, id: `Q${++this.quarantineCount}` })
  }

  list(): Source[] {
    return [...this.sources]
  }
}

export function injectionReasons(findings: ReturnType<typeof screenUntrustedText>['findings']): QuarantineReason[] {
  const reasons: QuarantineReason[] = []
  if (findings.some(isInjectionFinding)) reasons.push('prompt-injection')
  if (findings.some((f) => f.type === 'hidden-content')) reasons.push('hidden-content')
  return reasons
}

export function describeFindings(findings: ReturnType<typeof screenUntrustedText>['findings']): string[] {
  return findings.map((f) => `${f.type}: "${f.excerpt}"`)
}
