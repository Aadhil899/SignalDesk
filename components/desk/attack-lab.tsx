'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { errorBodySchema, redTeamReportSchema } from '@/lib/schemas'
import type { RedTeamReport } from '@/lib/types'

export function AttackLab() {
  const [report, setReport] = useState<RedTeamReport | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function runAttackLab() {
    setBusy(true)
    setError(null)
    setReport(null)
    try {
      const response = await fetch('/api/redteam', { cache: 'no-store' })
      const payload: unknown = await response.json().catch(() => null)
      if (!response.ok) {
        const failure = errorBodySchema.safeParse(payload)
        throw new Error((failure.success && failure.data.error) || 'Could not run the Attack Lab.')
      }
      const parsed = redTeamReportSchema.safeParse(payload)
      if (!parsed.success) throw new Error('The Attack Lab response was not in the expected format.')
      setReport(parsed.data)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not run the Attack Lab.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="attack-lab-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
      <div className="flex flex-col gap-1">
        <h2 id="attack-lab-heading" className="text-xl font-semibold">
          Attack Lab
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Run deterministic prompt-injection, source-spoofing, hype, hidden-content, and event-manipulation fixtures against the same
          screening rules used by research. No model is called.
        </p>
      </div>
      <div>
        <Button type="button" onClick={() => void runAttackLab()} disabled={busy} aria-busy={busy}>
          {busy ? 'Running checks…' : 'Run attack lab'}
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-sm leading-relaxed text-destructive">
          {error}
        </p>
      )}

      {report && (
        <div className="flex flex-col gap-3">
          <p role="status" aria-live="polite" className="text-sm font-medium">
            {report.passed} of {report.total} checks passed
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-2xl text-left text-sm">
              <caption className="sr-only">Live Attack Lab screening fixture results</caption>
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Check
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Category
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Expected / actual
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Result
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.cases.map((testCase) => (
                  <tr key={testCase.id} className="border-b align-top last:border-0">
                    <th scope="row" className="py-3 pr-4 font-medium">
                      <span>{testCase.label}</span>
                      <span className="mt-1 block font-normal leading-relaxed text-muted-foreground">{testCase.detail}</span>
                    </th>
                    <td className="py-3 pr-4">{testCase.category}</td>
                    <td className="py-3 pr-4 font-mono">
                      {testCase.expected} / {testCase.actual}
                    </td>
                    <td className={`py-3 font-semibold ${testCase.pass ? 'text-primary' : 'text-destructive'}`}>
                      {testCase.pass ? 'PASS' : 'FAIL'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
