'use client'

import { useState } from 'react'
import { DebateView } from '@/components/desk/debate-view'
import { EvidencePanel } from '@/components/desk/evidence-panel'
import { ForecastCard } from '@/components/desk/forecast-card'
import { HeadlineSentimentCard } from '@/components/desk/headline-sentiment'
import { PlainExplanation } from '@/components/desk/plain-explanation'
import type { Ref } from 'react'
import type { ResearchReport } from '@/lib/types'

export function ReportView({ report, headingRef }: { report: ResearchReport; headingRef?: Ref<HTMLElement> }) {
  const [activeCitation, setActiveCitation] = useState<{ sourceId: string; quote: string } | null>(null)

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
      <HeadlineSentimentCard sentiment={report.headlineSentiment} />
      <PlainExplanation explanation={report.explanation} onCitationClick={setActiveCitation} />
      <DebateView
        debate={report.debate}
        rebuttals={report.rebuttals}
        verdict={report.verdict}
        sources={report.sources}
        onCitationClick={setActiveCitation}
      />
      <EvidencePanel report={report} activeCitation={activeCitation} />
    </article>
  )
}
