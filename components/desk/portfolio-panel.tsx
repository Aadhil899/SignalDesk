'use client'

import { BriefcaseIcon, CheckCircle2Icon, XCircleIcon, XIcon } from 'lucide-react'
import useSWRMutation from 'swr/mutation'
import { Button } from '@/components/ui/button'
import { QuantScreen } from '@/components/desk/quant-screen'
import { RISK_LIMITS } from '@/lib/config'
import { errorBodySchema, portfolioResultSchema } from '@/lib/schemas'
import { formatDateTime, formatInr, formatPct, formatPrice, formatSignedPct } from '@/lib/format'
import { rankQuantScreen } from '@/lib/portfolio/quant-screen'
import type { PortfolioCandidate, PortfolioResult, ResearchReport } from '@/lib/types'
import { cn } from '@/lib/utils'

async function buildPortfolio(url: string, { arg }: { arg: PortfolioCandidate[] }): Promise<PortfolioResult> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ candidates: arg }),
  })
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const failure = errorBodySchema.safeParse(payload)
    throw new Error((failure.success && failure.data.error) || 'Could not build portfolio.')
  }
  const parsed = portfolioResultSchema.safeParse(payload)
  if (!parsed.success) throw new Error('The portfolio response was not in the expected format.')
  return parsed.data
}

export function PortfolioPanel({ researched, onRemove }: { researched: ResearchReport[]; onRemove: (symbol: string) => void }) {
  const { trigger, data, error, isMutating, reset } = useSWRMutation('/api/portfolio', buildPortfolio)

  function handleBuild() {
    // Failures are surfaced through `error` below, so the rejected promise is not rethrown.
    const reportsBySymbol = new Map(researched.map((report) => [report.company.symbol, report]))
    const candidates = rankQuantScreen(researched, RISK_LIMITS.maxPositions).flatMap(({ symbol }) => {
      const report = reportsBySymbol.get(symbol)
      return report ? [{ symbol, probabilityOutperform: report.forecast.probabilityOutperform, token: report.forecastToken }] : []
    })
    void trigger(candidates, { throwOnError: false })
  }

  return (
    <section aria-labelledby="portfolio-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h2 id="portfolio-heading" className="flex items-center gap-2 text-xl font-semibold">
          <BriefcaseIcon className="size-5 text-primary" aria-hidden="true" />
          Paper portfolio
        </h2>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
          {formatInr(RISK_LIMITS.startingCapital)} of simulated money. Max {formatPct(RISK_LIMITS.maxPositionWeight, 0)} per stock,{' '}
          {formatPct(RISK_LIMITS.maxSectorWeight, 0)} per sector, at least {formatPct(RISK_LIMITS.minCashWeight, 0)} in cash, and a{' '}
          {formatPct(RISK_LIMITS.maxDrawdown, 0)} drawdown limit. Only stocks forecast to beat the index are bought.
        </p>
      </div>

      <QuantScreen reports={researched} />

      {researched.length === 0 ? (
        <p className="rounded-lg bg-background p-4 text-sm text-muted-foreground">Research one or more companies above to add them here.</p>
      ) : (
        <ul className="flex flex-wrap gap-2" aria-label="Researched companies">
          {researched.map((r) => (
            <li key={r.company.symbol} className="flex items-center gap-2 rounded-md border bg-background pl-3 text-sm">
              <span className="font-mono font-medium">{r.company.symbol}</span>
              <span className="text-muted-foreground">{Math.round(r.forecast.probabilityOutperform * 100)}%</span>
              <button
                type="button"
                onClick={() => {
                  onRemove(r.company.symbol)
                  reset()
                }}
                className="inline-flex size-11 items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={`Remove ${r.company.name}`}
              >
                <XIcon className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {researched.length > RISK_LIMITS.maxPositions && (
        <p className="text-sm text-muted-foreground">
          The portfolio uses the top {RISK_LIMITS.maxPositions} names by the model-free quant ranking; the full watchlist remains saved.
        </p>
      )}

      <div>
        <Button size="lg" onClick={handleBuild} disabled={researched.length === 0 || isMutating} aria-busy={isMutating}>
          {isMutating ? 'Building…' : 'Build paper portfolio'}
        </Button>
      </div>

      <p role="status" className="sr-only">
        {data ? `Paper portfolio ready with ${data.holdings.length} holdings.` : ''}
      </p>
      <div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error.message}
          </p>
        )}
        {data && <PortfolioResultView result={data} />}
      </div>
    </section>
  )
}

export function PortfolioResultView({ result }: { result: PortfolioResult }) {
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { label: 'Invested', value: formatInr(result.invested) },
          { label: 'Cash', value: `${formatInr(result.cash)} (${formatPct(result.cashWeight)})` },
          { label: 'Holdings', value: String(result.holdings.length) },
          { label: 'Worst past 1-year fall', value: formatPct(-result.historicalMaxDrawdown) },
        ].map((s) => (
          <div key={s.label} className="flex flex-col gap-1 rounded-lg bg-background p-3">
            <dt className="text-sm text-muted-foreground">{s.label}</dt>
            <dd className="font-mono font-medium">{s.value}</dd>
          </div>
        ))}
      </dl>
      <p className="rounded-lg border bg-background p-3 text-sm leading-relaxed text-muted-foreground">{result.cashExplanation}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="stop-loss-heading" className="flex flex-col gap-2">
          <h3 id="stop-loss-heading" className="font-semibold">
            Paper stop-loss watch
          </h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Reference level is {formatPct(RISK_LIMITS.stopLossFraction)} below the current price. This is a warning, not an automatic order.
          </p>
          {result.stopLossWarnings.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {result.stopLossWarnings.map((warning) => (
                <li key={warning.symbol} className="rounded-lg border border-caution/50 bg-caution/10 p-3 text-sm">
                  <span className="font-mono font-medium">{warning.symbol}</span> crossed the reference level in the past-year price history
                  (maximum drawdown {formatPct(warning.historicalMaxDrawdown)}; level {formatPrice(warning.stopLossPrice)}).
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No held stock crossed its paper stop-loss reference in the past-year price history.
            </p>
          )}
        </section>

        <section aria-labelledby="correlation-heading" className="flex flex-col gap-2">
          <h3 id="correlation-heading" className="font-semibold">
            Correlation warnings
          </h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Pairs with daily-return correlation at or above {formatPct(RISK_LIMITS.highCorrelationThreshold)} may concentrate market risk.
          </p>
          {result.correlationWarnings.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {result.correlationWarnings.map(({ symbolA, symbolB, correlation }) => (
                <li key={`${symbolA}-${symbolB}`} className="rounded-lg border border-caution/50 bg-caution/10 p-3 text-sm">
                  <span className="font-mono font-medium">
                    {symbolA} and {symbolB}
                  </span>
                  : {formatPct(correlation)} correlation across aligned daily returns.
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No held pair crossed the configured correlation threshold.</p>
          )}
        </section>
      </div>

      {result.holdings.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-xl text-left text-sm">
            <caption className="sr-only">Paper portfolio holdings, prices as of {formatDateTime(result.pricesAsOf)}</caption>
            <thead className="border-b text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Stock
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Paper stop-loss
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Sector
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Shares
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Price
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Value
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Weight
                </th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {result.holdings.map((h) => (
                <tr key={h.symbol} className="border-b last:border-0">
                  <th scope="row" className="py-2 pr-4 font-medium">
                    {h.symbol}
                  </th>
                  <td className="py-2 pr-4 text-right">{formatPrice(h.stopLossPrice)}</td>
                  <td className="py-2 pr-4 font-sans">{h.sector}</td>
                  <td className="py-2 pr-4 text-right">{h.shares}</td>
                  <td className="py-2 pr-4 text-right">{formatPrice(h.price)}</td>
                  <td className="py-2 pr-4 text-right">{formatInr(h.value)}</td>
                  <td className="py-2 text-right">{formatPct(h.weight)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section aria-labelledby="sector-exposure-heading" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 id="sector-exposure-heading" className="font-semibold">
            Sector exposure
          </h3>
          <span className="text-xs text-muted-foreground">30% cap per sector</span>
        </div>
        {result.sectorExposure.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {result.sectorExposure.map(({ sector, weight }) => {
              const cap = RISK_LIMITS.maxSectorWeight
              const meterValue = Math.min(Math.max(weight, 0), cap) * 100
              return (
                <li key={sector} className="flex flex-col gap-1">
                  <div className="flex justify-between gap-2 text-sm">
                    <span>{sector}</span>
                    <span className="font-mono">
                      {formatPct(weight)} / {formatPct(cap, 0)}
                    </span>
                  </div>
                  <div
                    role="meter"
                    aria-label={`${sector} sector exposure`}
                    aria-valuemin={0}
                    aria-valuemax={cap * 100}
                    aria-valuenow={meterValue}
                    aria-valuetext={`${formatPct(weight)} of ${formatPct(cap, 0)} sector cap`}
                    className="h-2 overflow-hidden rounded-full bg-muted"
                  >
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(meterValue / (cap * 100)) * 100}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No sector exposure.</p>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">Risk checks</h3>
          <ul className="flex flex-col gap-2">
            {result.checks.map((c) => (
              <li key={c.rule} className="flex items-start gap-2 text-sm">
                {c.pass ? (
                  <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                ) : (
                  <XCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                )}
                <span className="leading-relaxed">
                  <span className="sr-only">{c.pass ? 'Pass: ' : 'Fail: '}</span>
                  {c.rule} — <span className="font-mono">{c.actual}</span> <span className="text-muted-foreground">(limit {c.limit})</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">Stress tests</h3>
          <ul className="flex flex-col gap-2">
            {result.stressTests.map((s) => (
              <li
                key={s.scenario}
                className={cn(
                  'flex flex-col gap-0.5 rounded-lg p-3 text-sm',
                  s.withinDrawdownLimit ? 'bg-background' : 'bg-caution text-caution-foreground',
                )}
              >
                <span className="flex justify-between gap-2 font-medium">
                  {s.scenario}
                  <span className="font-mono">
                    {formatSignedPct(s.impactFraction)} ({formatInr(s.impactValue)})
                  </span>
                </span>
                <span className="text-xs leading-relaxed opacity-90">
                  {s.description} {s.basis === 'assumption' ? '(illustrative assumption)' : '(from price history)'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {(result.adjustments.length > 0 || result.excluded.length > 0) && (
        <div className="flex flex-col gap-1 text-sm leading-relaxed text-muted-foreground">
          {result.adjustments.map((a) => (
            <p key={a}>{a}</p>
          ))}
          {result.excluded.map((e) => (
            <p key={e.symbol}>
              <span className="font-mono">{e.symbol}</span> not bought: {e.reason}
            </p>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Prices as of {formatDateTime(result.pricesAsOf)}.</p>
    </div>
  )
}
