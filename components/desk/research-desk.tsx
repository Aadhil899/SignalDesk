'use client'

import { startTransition, useEffect, useRef, useState } from 'react'
import { AttackLab } from '@/components/desk/attack-lab'
import { CompareView } from '@/components/desk/compare-view'
import { JudgeConsole } from '@/components/desk/judge-console'
import { PortfolioPanel } from '@/components/desk/portfolio-panel'
import { ReportView } from '@/components/desk/report-view'
import { ResearchForm, type ResearchFormValues } from '@/components/desk/research-form'
import { STAGES, StageProgress } from '@/components/desk/stage-progress'
import { streamResearch } from '@/lib/client/research-stream'
import { loadWatchlist, saveWatchlist } from '@/lib/client/watchlist'
import type { ResearchItem, ResearchReport, ResearchStage } from '@/lib/types'
import type { Company } from '@/lib/universe'

type RunState =
  { status: 'idle' } | { status: 'running'; stage: ResearchStage | null } | { status: 'error'; message: string } | { status: 'done' }

interface ResearchComparison {
  before: ResearchReport
  after: ResearchReport
  beforeReports: ResearchReport[]
  afterReports: ResearchReport[]
}

export function ResearchDesk({ universe }: { universe: readonly Company[] }) {
  const [run, setRun] = useState<RunState>({ status: 'idle' })
  const [report, setReport] = useState<ResearchReport | null>(null)
  const [watchlist, setWatchlist] = useState<Record<string, ResearchReport>>({})
  const [watchlistReady, setWatchlistReady] = useState(false)
  const [watchlistCanPersist, setWatchlistCanPersist] = useState(false)
  const [watchlistNotice, setWatchlistNotice] = useState<string | null>(null)
  const [comparison, setComparison] = useState<ResearchComparison | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const reportRef = useRef<HTMLElement | null>(null)

  // Move focus to the finished report so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (report) reportRef.current?.focus()
  }, [report])

  useEffect(() => {
    try {
      const loaded = loadWatchlist(window.localStorage)
      startTransition(() => {
        setWatchlist(Object.fromEntries(loaded.reports.map((saved) => [saved.company.symbol, saved])))
        setWatchlistCanPersist(loaded.canPersist)
        setWatchlistNotice(loaded.warning)
        setWatchlistReady(true)
      })
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown storage error'
      startTransition(() => {
        setWatchlistNotice(`Saved watchlist could not be read: ${reason}`)
        setWatchlistReady(true)
      })
    }
  }, [])

  useEffect(() => {
    if (!watchlistReady || !watchlistCanPersist) return
    try {
      const notice = saveWatchlist(window.localStorage, Object.values(watchlist))
      if (notice !== watchlistNotice) startTransition(() => setWatchlistNotice(notice))
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown storage error'
      const notice = `Watchlist changes could not be saved in this browser: ${reason}`
      if (notice !== watchlistNotice) startTransition(() => setWatchlistNotice(notice))
    }
  }, [watchlist, watchlistCanPersist, watchlistNotice, watchlistReady])

  async function handleResearch(values: ResearchFormValues) {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setRun({ status: 'running', stage: null })
    setReport(null)
    setComparison(null)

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

  async function handleAcceptedItem(item: ResearchItem): Promise<ResearchReport | null> {
    if (!report) return null
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const previous = report
    const beforeReports = Object.values(watchlist)
    const afterReports = beforeReports.some((entry) => entry.company.symbol === previous.company.symbol)
      ? beforeReports.map((entry) => (entry.company.symbol === previous.company.symbol ? previous : entry))
      : [...beforeReports, previous]
    let updatedReport: ResearchReport | null = null
    let streamError: string | null = null
    setRun({ status: 'running', stage: null })

    try {
      await streamResearch(
        { symbol: previous.company.symbol, feedItems: [item] },
        (event) => {
          if (event.type === 'stage') setRun({ status: 'running', stage: event.stage })
          if (event.type === 'error') {
            streamError = event.message
            setRun({ status: 'error', message: event.message })
          }
          if (event.type === 'result') {
            updatedReport = event.report
            const nextReports = beforeReports.some((entry) => entry.company.symbol === event.report.company.symbol)
              ? beforeReports.map((entry) => (entry.company.symbol === event.report.company.symbol ? event.report : entry))
              : [...beforeReports, event.report]
            setReport(event.report)
            setWatchlist((current) => ({ ...current, [event.report.company.symbol]: event.report }))
            setComparison({
              before: previous,
              after: event.report,
              beforeReports: afterReports,
              afterReports: nextReports,
            })
            setRun({ status: 'done' })
          }
        },
        controller.signal,
      )
    } catch (error) {
      if (controller.signal.aborted) return null
      setRun({ status: 'error', message: error instanceof Error ? error.message : 'Something went wrong.' })
      throw error
    }

    if (!updatedReport) throw new Error(streamError ?? 'The research run ended without a result; the previous report is unchanged.')
    return updatedReport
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
      <AttackLab />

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
      {report && <JudgeConsole report={report} onAcceptedItem={handleAcceptedItem} />}
      {comparison && <CompareView key={comparison.after.id} {...comparison} />}
      {watchlistNotice && (
        <p role="alert" className="rounded-lg border border-caution/40 bg-caution/10 p-3 text-sm text-caution-foreground">
          {watchlistNotice}
        </p>
      )}

      <PortfolioPanel
        researched={researched}
        onRemove={(symbol) => {
          setWatchlistCanPersist(true)
          setWatchlist((current) => {
            const next = { ...current }
            delete next[symbol]
            return next
          })
        }}
      />
    </div>
  )
}
