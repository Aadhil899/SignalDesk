'use client'

import { useState } from 'react'
import { CitedSentenceView } from '@/components/desk/cited-sentence'
import type { Explanation } from '@/lib/types'
import { cn } from '@/lib/utils'

export function PlainExplanation({
  explanation,
  onCitationClick,
}: {
  explanation: Explanation
  onCitationClick?: (selection: { sourceId: string; quote: string }) => void
}) {
  const [language, setLanguage] = useState<'en' | 'hi'>('en')
  const sentences = (language === 'en' ? explanation.summary : explanation.hindiSummary).filter((sentence) => sentence.claims.length > 0)
  const glossary = explanation.glossary.filter((entry) => entry.meaning.claims.length > 0)

  return (
    <section aria-labelledby="explain-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="explain-heading" className="text-lg font-semibold">
          In plain words
        </h3>
        <div role="group" aria-label="Explanation language" className="flex rounded-md border p-0.5">
          {(['en', 'hi'] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              aria-pressed={language === lang}
              onClick={() => setLanguage(lang)}
              className={cn(
                'rounded px-3 py-1 text-sm font-medium',
                language === lang ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {lang === 'en' ? 'English' : 'हिन्दी'}
            </button>
          ))}
        </div>
      </div>
      <div lang={language} className="flex flex-col gap-2 text-pretty leading-relaxed">
        {sentences.length > 0 ? (
          sentences.map((sentence, index) => (
            <p key={`${language}-${index}`}>
              <CitedSentenceView sentence={sentence} onCitationClick={onCitationClick} />
            </p>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">No cited explanation is available.</p>
        )}
      </div>
      {glossary.length > 0 && (
        <dl className="grid gap-3 md:grid-cols-2">
          {glossary.map((g) => (
            <div key={g.term} className="rounded-lg bg-background p-3">
              <dt className="text-sm font-semibold">{g.term}</dt>
              <dd className="text-sm leading-relaxed text-muted-foreground">
                <CitedSentenceView sentence={g.meaning} onCitationClick={onCitationClick} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
