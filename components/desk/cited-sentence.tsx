'use client'

import type { CitedSentence } from '@/lib/types'

export function CitedSentenceView({
  sentence,
  onCitationClick,
}: {
  sentence: CitedSentence
  onCitationClick?: (selection: { sourceId: string; quote: string }) => void
}) {
  if (sentence.claims.length === 0) return null

  const citedClaims = [...new Map(sentence.claims.map((claim) => [claim.id, claim])).values()]
  return (
    <span>
      {sentence.text}{' '}
      <span className="inline-flex gap-1">
        {citedClaims.map((claim) => (
          <a
            key={claim.id}
            href={`#source-${claim.sourceId}`}
            onClick={() => onCitationClick?.({ sourceId: claim.sourceId, quote: claim.quote })}
            aria-label={`Highlight quote from ${claim.sourceId}: ${claim.quote}`}
            className="font-mono text-xs text-primary underline-offset-2 hover:underline"
          >
            [{claim.id}]
          </a>
        ))}
      </span>
    </span>
  )
}
