import { formatPct, formatSignedPct } from '@/lib/format'
import { rankQuantScreen } from '@/lib/portfolio/quant-screen'
import type { ResearchReport } from '@/lib/types'

export function QuantScreen({ reports }: { reports: readonly ResearchReport[] }) {
  const picks = rankQuantScreen(reports)

  return (
    <section aria-labelledby="quant-screen-heading" className="flex flex-col gap-3 rounded-lg border bg-background p-4">
      <div>
        <h3 id="quant-screen-heading" className="font-semibold">
          Top three quant screen — no model calls
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Ranks saved research by rolling 20-session outperformance rate, then 1-month relative return, then lower volatility.
        </p>
      </div>
      {picks.length > 0 ? (
        <ol className="flex flex-col gap-2">
          {picks.map((pick, index) => (
            <li
              key={pick.symbol}
              className="flex flex-col gap-1 rounded-md border p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="font-medium">
                {index + 1}. <span className="font-mono">{pick.symbol}</span> — {pick.name}
              </span>
              <span className="text-xs text-muted-foreground">
                Beat rate {formatPct(pick.outperformanceRate)} · relative 1-month {formatSignedPct(pick.relativeReturn1m)} · volatility{' '}
                {formatPct(pick.annualizedVolatility)}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">Research companies to build a data-only ranking.</p>
      )}
    </section>
  )
}
