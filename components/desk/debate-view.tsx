import type { AgentArgument, DebateRebuttal, Source, VerifiedClaim, Verdict } from '@/lib/types'
import { CitedSentenceView } from '@/components/desk/cited-sentence'

const ROLE_LABEL = { bull: 'Bull analyst', bear: 'Bear analyst', quant: 'Quant analyst' } as const

function ClaimItem({
  claim,
  sources,
  onCitationClick,
}: {
  claim: VerifiedClaim
  sources: Map<string, Source>
  onCitationClick?: (selection: { sourceId: string; quote: string }) => void
}) {
  const source = sources.get(claim.sourceId)
  return (
    <li className="flex flex-col gap-1 text-sm leading-relaxed">
      <span>{claim.text}</span>
      <blockquote className="border-l-2 border-primary/40 pl-2 text-xs text-muted-foreground">
        <a
          href={`#source-${claim.sourceId}`}
          onClick={() => onCitationClick?.({ sourceId: claim.sourceId, quote: claim.quote })}
          aria-label={`Highlight quote from ${claim.sourceId}: ${claim.quote}`}
          className="hover:underline"
        >
          “{claim.quote}”
        </a>
      </blockquote>
      <a
        href={`#source-${claim.sourceId}`}
        onClick={() => onCitationClick?.({ sourceId: claim.sourceId, quote: claim.quote })}
        className="font-mono text-xs text-primary underline-offset-2 hover:underline"
      >
        [{claim.sourceId}] {source?.publisher ?? 'source'}
        <span className="sr-only"> — jump to source</span>
      </a>
    </li>
  )
}

export function DebateView({
  debate,
  rebuttals = [],
  verdict,
  sources,
  onCitationClick,
}: {
  debate: AgentArgument[]
  rebuttals?: DebateRebuttal[]
  verdict: Verdict
  sources: Source[]
  onCitationClick?: (selection: { sourceId: string; quote: string }) => void
}) {
  const sourceMap = new Map(sources.map((s) => [s.id, s]))
  const scores = new Map(verdict.agentScores.map((s) => [s.role, s]))

  return (
    <section aria-labelledby="debate-heading" className="flex flex-col gap-4">
      <h3 id="debate-heading" className="text-lg font-semibold">
        The debate
      </h3>
      <div className="grid gap-4 md:grid-cols-3">
        {debate.map((arg) => {
          const score = scores.get(arg.role)
          return (
            <div key={arg.role} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="font-semibold">{ROLE_LABEL[arg.role]}</h4>
                {score && <span className="font-mono text-xs text-muted-foreground">evidence {score.evidenceScore}/10</span>}
              </div>
              {score?.note && score.note.claims.length > 0 && (
                <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
                  Judge&apos;s note: <CitedSentenceView sentence={score.note} onCitationClick={onCitationClick} />
                </p>
              )}
              <p className="text-sm font-medium">{arg.title}</p>
              <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{arg.summary}</p>
              <div className="border-t pt-3">
                <p className="mb-1 text-xs font-medium text-muted-foreground">Analyst opinion — risks</p>
                {arg.risks.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
                    {arg.risks.map((risk) => (
                      <li key={risk}>{risk}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No risks listed.</p>
                )}
              </div>
              {arg.verifiedClaims.length > 0 ? (
                <ul className="flex flex-col gap-3 border-t pt-3">
                  {arg.verifiedClaims.map((c) => (
                    <ClaimItem key={c.id} claim={c} sources={sourceMap} onCitationClick={onCitationClick} />
                  ))}
                </ul>
              ) : (
                <p className="border-t pt-3 text-sm text-muted-foreground">No claims survived verification.</p>
              )}
              {arg.rejectedClaims.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer py-2 text-muted-foreground">
                    {arg.rejectedClaims.length} {arg.rejectedClaims.length === 1 ? 'claim' : 'claims'} removed
                  </summary>
                  <ul className="mt-2 flex flex-col gap-2">
                    {arg.rejectedClaims.map((c) => (
                      <li key={`${c.sourceId}-${c.quote}-${c.text}`} className="leading-relaxed">
                        <span className="sr-only">Removed claim: </span>
                        <s className="text-muted-foreground">{c.text}</s>
                        <span className="block text-xs text-destructive">{c.reason}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )
        })}
      </div>

      {rebuttals.length > 0 && (
        <section aria-labelledby="rebuttal-heading" className="flex flex-col gap-3">
          <h4 id="rebuttal-heading" className="text-base font-semibold">
            Second-round rebuttals
          </h4>
          <ol className="flex flex-col gap-3">
            {rebuttals.map((rebuttal) => (
              <li key={`${rebuttal.speaker}-${rebuttal.respondsTo.id}`} className="rounded-xl border bg-card p-4">
                <article className="flex flex-col gap-3">
                  <div>
                    <h5 className="text-sm font-semibold">{ROLE_LABEL[rebuttal.respondsTo.agent]} — strongest verified claim</h5>
                    <ul className="mt-2">
                      <ClaimItem claim={rebuttal.respondsTo} sources={sourceMap} onCitationClick={onCitationClick} />
                    </ul>
                  </div>
                  <div className="border-l-2 border-primary/40 pl-3">
                    <h5 className="text-sm font-semibold">{ROLE_LABEL[rebuttal.speaker]} — rebuttal</h5>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{rebuttal.response}</p>
                  </div>
                  {rebuttal.supportingClaims.length > 0 && (
                    <div className="border-t pt-3">
                      <p className="mb-2 text-xs font-medium text-muted-foreground">Verified evidence used in this response</p>
                      <ul className="flex flex-col gap-3">
                        {rebuttal.supportingClaims.map((claim) => (
                          <ClaimItem key={claim.id} claim={claim} sources={sourceMap} onCitationClick={onCitationClick} />
                        ))}
                      </ul>
                    </div>
                  )}
                  {rebuttal.status === 'unavailable' && (
                    <p className="text-xs font-medium text-muted-foreground">
                      This rebuttal could not be generated; the claim remains unresolved.
                    </p>
                  )}
                </article>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="flex flex-col gap-3 rounded-xl border-2 border-primary bg-card p-4 md:p-6">
        <h4 className="font-semibold">Judge&apos;s verdict</h4>
        {verdict.thesis
          .filter((sentence) => sentence.claims.length > 0)
          .map((sentence, index) => (
            <p key={`thesis-${index}`} className="text-pretty font-medium leading-relaxed">
              <CitedSentenceView sentence={sentence} onCitationClick={onCitationClick} />
            </p>
          ))}
        {verdict.reasoning
          .filter((sentence) => sentence.claims.length > 0)
          .map((sentence, index) => (
            <p key={`reasoning-${index}`} className="text-pretty text-sm leading-relaxed text-muted-foreground">
              <CitedSentenceView sentence={sentence} onCitationClick={onCitationClick} />
            </p>
          ))}
        {verdict.keyEvidence.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Key evidence</p>
            <ul className="flex flex-wrap gap-2" aria-label="Key evidence">
              {verdict.keyEvidence.map((claim) => (
                <li key={claim.id}>
                  <a
                    href={`#source-${claim.sourceId}`}
                    onClick={() => onCitationClick?.({ sourceId: claim.sourceId, quote: claim.quote })}
                    className="inline-flex rounded-md border bg-background px-2 py-1 font-mono text-xs text-primary hover:bg-secondary"
                  >
                    [{claim.id}]
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {verdict.whatWouldChangeTheView.some((sentence) => sentence.claims.length > 0) && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">What would change this view</p>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed">
              {verdict.whatWouldChangeTheView
                .filter((sentence) => sentence.claims.length > 0)
                .map((item) => (
                  <li key={item.text}>
                    <CitedSentenceView sentence={item} onCitationClick={onCitationClick} />
                  </li>
                ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
