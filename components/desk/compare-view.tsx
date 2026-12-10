'use client'

import { useEffect, useMemo, useState } from 'react'
import { errorBodySchema, portfolioResultSchema } from '@/lib/schemas'
import { RISK_LIMITS } from '@/lib/config'
import { rankQuantScreen } from '@/lib/portfolio/quant-screen'
import type { PortfolioCandidate, PortfolioResult, ResearchReport, VerifiedClaim } from '@/lib/types'
import { formatPct, formatProbability, formatSignedPct } from '@/lib/format'

type PortfolioComparison =
  { status: 'loading' } | { status: 'ready'; before: PortfolioResult; after: PortfolioResult } | { status: 'error'; message: string }

function claimKey(claim: VerifiedClaim) {
  return `${claim.text}\u0000${claim.quote}`
}

function verifiedClaims(report: ResearchReport): VerifiedClaim[] {
  return report.debate.flatMap((argument) => argument.verifiedClaims)
}

async function buildComparisonPortfolio(candidates: PortfolioCandidate[]): Promise<PortfolioResult> {
  const response = await fetch('/api/portfolio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ candidates }),
  })
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const failure = errorBodySchema.safeParse(payload)
    throw new Error((failure.success && failure.data.error) || 'Could not compare paper holdings.')
  }
  const parsed = portfolioResultSchema.safeParse(payload)
  if (!parsed.success) throw new Error('The portfolio comparison response was not in the expected format.')
  return parsed.data
}

function portfolioCandidates(reports: ResearchReport[]): PortfolioCandidate[] {
  const reportsBySymbol = new Map(reports.map((report) => [report.company.symbol, report]))
  return rankQuantScreen(reports, RISK_LIMITS.maxPositions).flatMap(({ symbol }) => {
    const report = reportsBySymbol.get(symbol)
    return report ? [{ symbol, probabilityOutperform: report.forecast.probabilityOutperform, token: report.forecastToken }] : []
  })
}

export function CompareView({
  before,
  after,
  beforeReports,
  afterReports,
}: {
  before: ResearchReport
  after: ResearchReport
  beforeReports: ResearchReport[]
  afterReports: ResearchReport[]
}) {
  const [portfolio, setPortfolio] = useState<PortfolioComparison>({ status: 'loading' })
  const beforeCandidates = useMemo(() => portfolioCandidates(beforeReports), [beforeReports])
  const afterCandidates = useMemo(() => portfolioCandidates(afterReports), [afterReports])

  useEffect(() => {
    let active = true
    Promise.all([buildComparisonPortfolio(beforeCandidates), buildComparisonPortfolio(afterCandidates)])
      .then(([beforeResult, afterResult]) => {
        if (active) setPortfolio({ status: 'ready', before: beforeResult, after: afterResult })
      })
      .catch((error: unknown) => {
        if (active) setPortfolio({ status: 'error', message: error instanceof Error ? error.message : 'Could not compare paper holdings.' })
      })
    return () => {
      active = false
    }
  }, [beforeCandidates, afterCandidates])

  const { addedClaims, removedClaims } = useMemo(() => {
    const oldClaims = new Map(verifiedClaims(before).map((claim) => [claimKey(claim), claim]))
    const newClaims = new Map(verifiedClaims(after).map((claim) => [claimKey(claim), claim]))
    return {
      addedClaims: [...newClaims].filter(([key]) => !oldClaims.has(key)).map(([, claim]) => claim),
      removedClaims: [...oldClaims].filter(([key]) => !newClaims.has(key)).map(([, claim]) => claim),
    }
  }, [before, after])

  const beforeProbability = formatProbability(before.forecast.probabilityOutperform)
  const afterProbability = formatProbability(after.forecast.probabilityOutperform)
  const assumption = after.assumptions?.[0]
  const whyChanged = assumption
    ? `The forecast moved from ${beforeProbability} to ${afterProbability}. The accepted item was screened again and added as evidence. ${assumption.detail}`
    : `The forecast moved from ${beforeProbability} to ${afterProbability} after the accepted item was screened again and included in the research run. The comparison shows ${addedClaims.length} new and ${removedClaims.length} removed verified claims; forecasts remain uncertain and are not guarantees.`

  return (
    <section aria-labelledby="compare-heading" className="flex flex-col gap-5 rounded-xl border-2 border-primary/40 bg-card p-4 md:p-6">
      <h2 id="compare-heading" className="text-xl font-semibold">
        Before and after
      </h2>
      <div className="grid gap-3 md:grid-cols-2">
        {[
          { label: 'Before', report: before },
          { label: 'After', report: after },
        ].map(({ label, report }) => (
          <div key={label} className="rounded-lg border bg-background p-4">
            <h3 className="font-medium">{label}</h3>
            <p className="mt-1 font-mono text-2xl">{formatProbability(report.forecast.probabilityOutperform)}</p>
            <p className="text-sm text-muted-foreground">Direction: {report.forecast.direction}</p>
          </div>
        ))}
      </div>

      <p className="text-pretty text-sm leading-relaxed">{whyChanged}</p>

      {assumption && (
        <aside aria-label="Forecast assumption" className="rounded-lg border border-caution/50 bg-caution/10 p-3 text-sm">
          <p className="font-medium">{assumption.label} — illustrative assumption</p>
          <p className="mt-1 leading-relaxed">{assumption.detail}</p>
        </aside>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="font-medium">New verified claims</h3>
          {addedClaims.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
              {addedClaims.map((claim) => (
                <li key={claimKey(claim)}>{claim.text}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">None.</p>
          )}
        </div>
        <div>
          <h3 className="font-medium">Removed verified claims</h3>
          {removedClaims.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
              {removedClaims.map((claim) => (
                <li key={claimKey(claim)}>{claim.text}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">None.</p>
          )}
        </div>
      </div>

      <div>
        <h3 className="font-medium">Paper portfolio holdings</h3>
        {(beforeReports.length > RISK_LIMITS.maxPositions || afterReports.length > RISK_LIMITS.maxPositions) && (
          <p className="mt-1 text-xs text-muted-foreground">
            Both portfolios use up to the top {RISK_LIMITS.maxPositions} names by the same model-free quant ranking.
          </p>
        )}
        {portfolio.status === 'loading' && (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            Comparing holdings…
          </p>
        )}
        {portfolio.status === 'error' && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {portfolio.message}
          </p>
        )}
        {portfolio.status === 'ready' && (
          <div className="mt-2 overflow-x-auto">
            {portfolio.before.holdings.length === 0 && portfolio.after.holdings.length === 0 ? (
              <p className="text-sm text-muted-foreground">No qualifying holdings before or after the update.</p>
            ) : (
              <table className="w-full min-w-80 text-left text-sm">
                <caption className="sr-only">Paper portfolio holding weights before and after the new evidence</caption>
                <thead className="border-b text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Symbol
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-medium">
                      Before
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      After
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...new Set([...portfolio.before.holdings, ...portfolio.after.holdings].map((holding) => holding.symbol))].map(
                    (symbol) => {
                      const oldHolding = portfolio.before.holdings.find((holding) => holding.symbol === symbol)
                      const newHolding = portfolio.after.holdings.find((holding) => holding.symbol === symbol)
                      return (
                        <tr key={symbol} className="border-b last:border-0">
                          <th scope="row" className="py-2 pr-4 font-mono font-medium">
                            {symbol}
                          </th>
                          <td className="py-2 pr-4 text-right font-mono">{oldHolding ? formatPct(oldHolding.weight) : 'Not held'}</td>
                          <td className="py-2 text-right font-mono">{newHolding ? formatPct(newHolding.weight) : 'Not held'}</td>
                        </tr>
                      )
                    },
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {portfolio.status === 'ready' && (
        <div>
          <h3 className="font-medium">Portfolio stress comparison</h3>
          <p className="mt-1 text-xs text-muted-foreground">Estimated portfolio impacts before and after the accepted evidence update.</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-80 text-left text-sm">
              <caption className="sr-only">Portfolio stress-test impacts before and after the evidence update</caption>
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Scenario
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">
                    Before
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">
                    After
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...new Set([...portfolio.before.stressTests, ...portfolio.after.stressTests].map((stress) => stress.scenario))].map(
                  (scenario) => {
                    const oldStress = portfolio.before.stressTests.find((stress) => stress.scenario === scenario)
                    const newStress = portfolio.after.stressTests.find((stress) => stress.scenario === scenario)
                    const change = oldStress && newStress ? newStress.impactFraction - oldStress.impactFraction : undefined
                    return (
                      <tr key={scenario} className="border-b last:border-0">
                        <th scope="row" className="py-2 pr-4 font-medium">
                          {scenario}
                        </th>
                        <td className="py-2 pr-4 text-right font-mono">{oldStress ? formatSignedPct(oldStress.impactFraction) : 'N/A'}</td>
                        <td className="py-2 pr-4 text-right font-mono">{newStress ? formatSignedPct(newStress.impactFraction) : 'N/A'}</td>
                        <td className="py-2 text-right font-mono">{change === undefined ? 'N/A' : formatSignedPct(change)}</td>
                      </tr>
                    )
                  },
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
