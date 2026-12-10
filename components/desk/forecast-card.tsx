import { ShieldCheckIcon, TriangleAlertIcon } from 'lucide-react'
import { formatDateTime, formatPct, formatPrice, formatProbability, formatSignedPct } from '@/lib/format'
import type { ResearchReport } from '@/lib/types'
import { cn } from '@/lib/utils'

const DIRECTION_LABEL = { outperform: 'Likely to beat', underperform: 'Likely to lag', 'in-line': 'Roughly in line with' } as const
const formatPoints = (value: number) => `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)} percentage points`

export function ForecastCard({ report }: { report: ResearchReport }) {
  const { forecast, market, company, integrity, event } = report
  const pct = forecast.probabilityOutperform * 100

  const stats = [
    { label: 'Price', value: formatPrice(market.price) },
    { label: '1-month return', value: formatSignedPct(market.return1m) },
    { label: `${forecast.benchmark} 1-month`, value: formatSignedPct(market.benchmarkReturn1m) },
    { label: 'Annual volatility', value: formatPct(market.annualizedVolatility) },
    { label: 'Worst 1-year fall', value: formatPct(-market.maxDrawdown1y) },
  ]

  return (
    <section aria-labelledby="forecast-heading" className="flex flex-col gap-6 rounded-xl border bg-card p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <p className="font-mono text-sm text-muted-foreground">
          {company.symbol} · {company.sector}
        </p>
        <h3 id="forecast-heading" className="text-balance text-2xl font-semibold tracking-tight">
          {company.name}
        </h3>
      </div>

      <div className="flex flex-col gap-6 md:flex-row md:items-center">
        <div className="flex flex-col gap-3 md:w-1/2">
          <p className="text-sm font-medium text-muted-foreground">
            {DIRECTION_LABEL[forecast.direction]} the {forecast.benchmark} over {forecast.horizonLabel}
          </p>
          <p className="font-mono text-5xl font-medium tracking-tight text-primary">
            {formatProbability(forecast.probabilityOutperform).replace('%', '')}
            <span className="text-2xl">%</span>
            <span className="sr-only"> probability of outperforming</span>
          </p>
          <div
            role="meter"
            aria-label="Probability of outperforming the benchmark"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Number.isInteger(pct) ? pct : Number(pct.toFixed(1))}
            className="relative h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            <div className="absolute inset-y-0 left-1/2 w-px bg-foreground/40" aria-hidden="true" />
          </div>
          <p className="text-pretty text-sm leading-relaxed">{forecast.statement}</p>
          <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{forecast.calibrationNote}</p>
        </div>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:w-1/2">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">{s.label}</dt>
              <dd className="font-mono text-base font-medium">{s.value}</dd>
            </div>
          ))}
          <div className="col-span-2 flex flex-col gap-1">
            <dt className="text-sm text-muted-foreground">Data as of</dt>
            <dd className="font-mono text-sm">{formatDateTime(market.asOf)}</dd>
          </div>
        </dl>
      </div>

      <section aria-label="Probability waterfall" className="flex flex-col gap-3 rounded-lg border bg-background p-4">
        <div>
          <h4 className="font-semibold">Probability waterfall</h4>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            The calibrated estimate starts from a historical prior, applies the judge&apos;s evidence adjustment, shrinks it when evidence
            is thin, then enforces the configured bounds.
          </p>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-sm text-muted-foreground">Historical prior</dt>
            <dd className="font-mono font-medium">{formatProbability(forecast.waterfall.priorProbability)}</dd>
            <dd className="text-xs leading-relaxed text-muted-foreground">
              Empirical beat rate in rolling {forecast.horizonTradingDays}-session windows over the past year.
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Judge&apos;s raw estimate</dt>
            <dd className="font-mono font-medium">{formatProbability(forecast.waterfall.judgeProbability)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Evidence adjustment</dt>
            <dd className="font-mono font-medium">{formatPoints(forecast.waterfall.evidenceAdjustment)}</dd>
            <dd className="text-xs text-muted-foreground">Raw estimate minus prior.</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Shrinkage retained</dt>
            <dd className="font-mono font-medium">{formatPct(forecast.waterfall.shrinkFactor, 0)}</dd>
            <dd className="text-xs text-muted-foreground">
              {formatPoints(forecast.waterfall.preCapProbability - forecast.waterfall.judgeProbability)} adjustment after shrinkage.
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Before probability bounds</dt>
            <dd className="font-mono font-medium">{formatProbability(forecast.waterfall.preCapProbability)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Allowed range</dt>
            <dd className="font-mono font-medium">
              {formatProbability(forecast.waterfall.probabilityFloor)}–{formatProbability(forecast.waterfall.probabilityCeiling)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Cap adjustment</dt>
            <dd className="font-mono font-medium">
              {Math.abs(forecast.waterfall.capAdjustment) < 1e-9 ? 'None' : formatPoints(forecast.waterfall.capAdjustment)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Calibrated probability</dt>
            <dd className="font-mono font-medium">{formatProbability(forecast.waterfall.calibratedProbability)}</dd>
          </div>
        </dl>
        {report.assumptions && report.assumptions.length > 0 && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            The labelled assumption below is applied after this calibrated value.
          </p>
        )}
      </section>

      <div className="flex flex-wrap gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2 py-1 text-accent-foreground">
          <ShieldCheckIcon className="size-4" aria-hidden="true" />
          {integrity.verifiedClaims} claims verified against sources
        </span>
        {integrity.rejectedClaims > 0 && (
          <span className="rounded-md bg-secondary px-2 py-1 text-secondary-foreground">
            {integrity.rejectedClaims} unsupported claims removed
          </span>
        )}
        {integrity.quarantinedItems > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-caution px-2 py-1 text-caution-foreground">
            <TriangleAlertIcon className="size-4" aria-hidden="true" />
            {integrity.quarantinedItems} items quarantined
          </span>
        )}
        <span className="rounded-md bg-secondary px-2 py-1 text-secondary-foreground">
          {integrity.injectionAttemptsBlocked} injection attempts blocked
        </span>
        {event && (
          <span
            className={cn(
              'rounded-md px-2 py-1',
              event.status === 'corroborated' ? 'bg-accent text-accent-foreground' : 'bg-caution text-caution-foreground',
            )}
          >
            Event {event.status === 'corroborated' ? 'confirmed' : event.status === 'contradicted' ? 'contradicted' : 'not confirmed'}:{' '}
            {event.headline}
          </span>
        )}
      </div>

      {event && <p className="text-sm leading-relaxed text-muted-foreground">{event.explanation}</p>}

      {report.assumptions?.map((assumption) => (
        <aside
          key={assumption.label}
          aria-label="Forecast assumption"
          className="rounded-lg border border-caution/50 bg-caution/10 p-3 text-sm"
        >
          <p className="font-medium">{assumption.label} — illustrative assumption</p>
          <p className="mt-1 leading-relaxed">{assumption.detail}</p>
        </aside>
      ))}

      {integrity.warnings.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm leading-relaxed text-caution-foreground">
          {integrity.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
