'use client'

import { useEffect, useRef, useState } from 'react'
import { PortfolioPanel } from '@/components/desk/portfolio-panel'
import { ReportView } from '@/components/desk/report-view'
import { ResearchForm, type ResearchFormValues } from '@/components/desk/research-form'
import { STAGES, StageProgress } from '@/components/desk/stage-progress'
import { streamResearch } from '@/lib/client/research-stream'
import type { ResearchReport, ResearchStage } from '@/lib/types'
import type { Company } from '@/lib/universe'

type RunState =
  { status: 'idle' } | { status: 'running'; stage: ResearchStage | null } | { status: 'error'; message: string } | { status: 'done' }

export function ResearchDesk({ universe }: { universe: readonly Company[] }) {
  const [run, setRun] = useState<RunState>({ status: 'idle' })
  const [report, setReport] = useState<ResearchReport | null>(null)
  const [watchlist, setWatchlist] = useState<Record<string, ResearchReport>>({})
  const abortRef = useRef<AbortController | null>(null)
  const reportRef = useRef<HTMLElement | null>(null)

  // Move focus to the finished report so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (report) reportRef.current?.focus()
  }, [report])

  async function handleResearch(values: ResearchFormValues) {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setRun({ status: 'running', stage: null })
    setReport(null)

    try {
      await streamResearch(
        values,
        (event) => {
          if (event.type === 'stage') setRun({ status: 'running', stage: event.stage })
          if (event.type === 'error') setRun({ status: 'error', message: event.message })
          if (event.type === 'result') {
            setReport(event.report)
            setWatchlist((current) => ({ ...current, [event.report.company.symbol]: event.report }))
            setRun({ status: 'done' })
          }
        },
        controller.signal,
      )
    } catch (error) {
      if (controller.signal.aborted) return
      setRun({ status: 'error', message: error instanceof Error ? error.message : 'Something went wrong.' })
    }
  }

  const researched = Object.values(watchlist)
  const announcement =
    run.status === 'running'
      ? `Step: ${STAGES.find((s) => s.id === run.stage)?.label ?? 'Starting research'}`
      : run.status === 'done' && report
        ? `Report ready for ${report.company.name}`
        : ''

  return (
    <div className="flex flex-col gap-8">
      <ResearchForm universe={universe} busy={run.status === 'running'} onSubmit={handleResearch} />

      {/* Announces only the current step and the final result, not the whole list. */}
      <p role="status" className="sr-only">
        {announcement}
      </p>

      <div className="flex flex-col gap-4">
        {run.status === 'running' && <StageProgress stage={run.stage} />}
        {run.status === 'error' && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-card p-4 text-sm leading-relaxed text-destructive">
            {run.message}
          </p>
        )}
      </div>

      {report && <ReportView report={report} headingRef={reportRef} />}

      <PortfolioPanel
        researched={researched}
        onRemove={(symbol) =>
          setWatchlist((current) => {
            const next = { ...current }
            delete next[symbol]
            return next
          })
        }
      />
    </div>
  )
}
