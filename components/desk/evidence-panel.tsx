import { ExternalLinkIcon } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import type { QuarantineReason, ResearchReport } from '@/lib/types'
import { cn } from '@/lib/utils'

const REASON_LABEL: Record<QuarantineReason, string> = {
  'prompt-injection': 'Tried to instruct the AI',
  'hidden-content': 'Hidden text',
  'hype-language': 'Hype language',
  'coordinated-hype': 'Coordinated hype',
  'uncorroborated-rumour': 'Unconfirmed rumour',
  'uncorroborated-allegation': 'Unverified allegation',
  'untrusted-publisher': 'Unknown publisher',
  'uncorroborated-event': 'Event not confirmed',
}

const TRUST_LABEL = {
  'verified-publisher': 'Trusted publisher',
  'computed-from-market-data': 'Computed from prices',
  'user-supplied': 'Your document',
} as const

function safeHref(url: string | undefined) {
  if (!url) return undefined
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : undefined
  } catch {
    return undefined
  }
}

function renderHighlightedPassage(passage: string, quote: string | undefined) {
  if (!quote) return passage
  const index = passage.indexOf(quote)
  if (index < 0) return passage
  return (
    <>
      {passage.slice(0, index)}
      <mark className="rounded bg-primary/20 px-0.5 text-foreground">{passage.slice(index, index + quote.length)}</mark>
      {passage.slice(index + quote.length)}
    </>
  )
}

export function EvidencePanel({
  report,
  activeCitation,
}: {
  report: ResearchReport
  activeCitation?: { sourceId: string; quote: string } | null
}) {
  return (
    <section aria-labelledby="evidence-heading" className="grid gap-4 md:grid-cols-5">
      <div className="flex flex-col gap-3 md:col-span-3">
        <h3 id="evidence-heading" className="text-lg font-semibold">
          Sources the analysts could use
        </h3>
        {report.documentPassages && (
          <p className="text-sm text-muted-foreground">
            Document passages: {report.documentPassages.usedPassages} used of {report.documentPassages.selectedPassages} selected (
            {report.documentPassages.totalPassages} total).
          </p>
        )}
        <ol className="flex flex-col gap-3">
          {report.sources.map((s) => {
            const href = safeHref(s.url)
            const activeQuote = activeCitation?.sourceId === s.id ? activeCitation.quote : undefined
            return (
              <li key={s.id} id={`source-${s.id}`} className="flex scroll-mt-4 flex-col gap-1 rounded-lg border bg-card p-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-medium text-primary">[{s.id}]</span>
                  <span className="rounded bg-secondary px-1.5 py-0.5 text-secondary-foreground">{TRUST_LABEL[s.trust]}</span>
                  <span className="text-muted-foreground">{s.publisher}</span>
                  {s.publishedAt && <span className="text-muted-foreground">· {formatDateTime(s.publishedAt)}</span>}
                </div>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-start gap-1 text-sm font-medium hover:underline"
                  >
                    {s.title}
                    <ExternalLinkIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : (
                  <p className="text-sm font-medium">{s.title}</p>
                )}
                <p className={cn('text-sm leading-relaxed text-muted-foreground', !activeQuote && 'line-clamp-3')}>
                  {renderHighlightedPassage(s.passage, activeQuote)}
                </p>
              </li>
            )
          })}
        </ol>
      </div>

      <section aria-labelledby="quarantine-heading" className="flex flex-col gap-3 md:col-span-2">
        <h3 id="quarantine-heading" className="text-lg font-semibold">
          Quarantined — kept away from the AI
        </h3>
        {report.quarantined.length === 0 ? (
          <p className="rounded-lg border bg-card p-3 text-sm text-muted-foreground">Nothing suspicious was found in this run.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {report.quarantined.map((q) => (
              <li
                key={q.id}
                className="flex flex-col gap-2 rounded-lg border border-caution-foreground/30 bg-caution p-3 text-caution-foreground"
              >
                <p className="text-sm font-medium">{q.title}</p>
                <div className="flex flex-wrap gap-1.5">
                  {q.reasons.map((r) => (
                    <span key={r} className="rounded bg-card px-1.5 py-0.5 text-xs font-medium">
                      {REASON_LABEL[r]}
                    </span>
                  ))}
                </div>
                {q.details.length > 0 && <p className="text-xs leading-relaxed">{q.details.join(' ')}</p>}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">{report.disclaimer}</p>
      </section>
    </section>
  )
}
