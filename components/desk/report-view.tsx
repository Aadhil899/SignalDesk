import { DebateView } from '@/components/desk/debate-view'
import { EvidencePanel } from '@/components/desk/evidence-panel'
import { ForecastCard } from '@/components/desk/forecast-card'
import { PlainExplanation } from '@/components/desk/plain-explanation'
import type { Ref } from 'react'
import type { ResearchReport } from '@/lib/types'

export function ReportView({ report, headingRef }: { report: ResearchReport; headingRef?: Ref<HTMLElement> }) {
  return (
    <article
      ref={headingRef}
      tabIndex={-1}
      aria-labelledby="report-heading"
      className="flex flex-col gap-6 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <h2 id="report-heading" className="sr-only">
        Research report for {report.company.name}
      </h2>
      <ForecastCard report={report} />
      <PlainExplanation explanation={report.explanation} />
      <DebateView debate={report.debate} verdict={report.verdict} sources={report.sources} />
      <EvidencePanel report={report} />
    </article>
  )
}
