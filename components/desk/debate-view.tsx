import type { AgentArgument, Source, VerifiedClaim, Verdict } from '@/lib/types'

const ROLE_LABEL = { bull: 'Bull analyst', bear: 'Bear analyst', quant: 'Quant analyst' } as const

function ClaimItem({ claim, sources }: { claim: VerifiedClaim; sources: Map<string, Source> }) {
  const source = sources.get(claim.sourceId)
  return (
    <li className="flex flex-col gap-1 text-sm leading-relaxed">
      <span>{claim.text}</span>
      <a href={`#source-${claim.sourceId}`} className="font-mono text-xs text-primary underline-offset-2 hover:underline">
        [{claim.sourceId}] {source?.publisher ?? 'source'}
        <span className="sr-only"> — jump to source</span>
      </a>
    </li>
  )
}

export function DebateView({ debate, verdict, sources }: { debate: AgentArgument[]; verdict: Verdict; sources: Source[] }) {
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
              {score && <p className="text-pretty text-xs leading-relaxed text-muted-foreground">Judge&apos;s note: {score.note}</p>}
              <p className="text-sm font-medium">{arg.title}</p>
              <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{arg.summary}</p>
              {arg.verifiedClaims.length > 0 ? (
                <ul className="flex flex-col gap-3 border-t pt-3">
                  {arg.verifiedClaims.map((c) => (
                    <ClaimItem key={c.id} claim={c} sources={sourceMap} />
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

      <div className="flex flex-col gap-3 rounded-xl border-2 border-primary bg-card p-4 md:p-6">
        <h4 className="font-semibold">Judge&apos;s verdict</h4>
        <p className="text-pretty font-medium leading-relaxed">{verdict.thesis}</p>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{verdict.reasoning}</p>
        {verdict.whatWouldChangeTheView.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">What would change this view</p>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed">
              {verdict.whatWouldChangeTheView.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
