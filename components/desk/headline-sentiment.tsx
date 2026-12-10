import type { HeadlineSentiment } from '@/lib/types'

const TONE_LABEL: Record<HeadlineSentiment['tone'], string> = {
  positive: 'Positive',
  neutral: 'Neutral',
  negative: 'Negative',
}

export function HeadlineSentimentCard({ sentiment }: { sentiment: HeadlineSentiment }) {
  const score = `${sentiment.netScore > 0 ? '+' : ''}${sentiment.netScore}`

  return (
    <section aria-labelledby="headline-sentiment-heading" className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:p-6">
      <div>
        <h2 id="headline-sentiment-heading" className="text-lg font-semibold">
          Headline sentiment
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Rule-based word signal from accepted, screened headlines only. Descriptive, not a forecast.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div className="rounded-lg bg-background p-3">
          <dt className="text-muted-foreground">Net score</dt>
          <dd className="font-mono font-medium">
            {score} / 100 · {TONE_LABEL[sentiment.tone]}
          </dd>
        </div>
        <div className="rounded-lg bg-background p-3">
          <dt className="text-muted-foreground">Positive</dt>
          <dd className="font-mono font-medium">{sentiment.positive}</dd>
        </div>
        <div className="rounded-lg bg-background p-3">
          <dt className="text-muted-foreground">Neutral</dt>
          <dd className="font-mono font-medium">{sentiment.neutral}</dd>
        </div>
        <div className="rounded-lg bg-background p-3">
          <dt className="text-muted-foreground">Negative</dt>
          <dd className="font-mono font-medium">{sentiment.negative}</dd>
        </div>
      </dl>
      {sentiment.headlines.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {sentiment.headlines.map((headline) => (
            <li key={headline.sourceId} className="flex flex-col gap-1 rounded-lg border bg-background p-3 text-sm">
              <a className="font-medium hover:underline" href={`#source-${headline.sourceId}`}>
                {headline.title}
              </a>
              <span className="text-xs text-muted-foreground">
                {headline.publisher} · {TONE_LABEL[headline.tone]}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border bg-background p-3 text-sm text-muted-foreground">
          No accepted headlines were available for this run; the score is neutral.
        </p>
      )}
    </section>
  )
}
