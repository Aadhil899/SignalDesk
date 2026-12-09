'use client'

import { FileTextIcon, SearchIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { INPUT_LIMITS } from '@/lib/config'
import type { Company } from '@/lib/universe'

export interface ResearchFormValues {
  symbol: string
  eventHeadline?: string
  document?: { name: string; text: string }
}

const fieldClass =
  'w-full rounded-md border border-input bg-card px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring'

export function ResearchForm({
  universe,
  busy,
  onSubmit,
}: {
  universe: readonly Company[]
  busy: boolean
  onSubmit: (values: ResearchFormValues) => void
}) {
  const ids = { symbol: useId(), event: useId(), doc: useId(), file: useId(), hint: useId() }
  const [symbol, setSymbol] = useState(universe[0]?.symbol ?? '')
  const [eventHeadline, setEventHeadline] = useState('')
  const [docName, setDocName] = useState('')
  const [docText, setDocText] = useState('')
  const [fileError, setFileError] = useState<string | null>(null)

  async function handleFile(file: File | undefined) {
    setFileError(null)
    if (!file) return
    if (!/\.(txt|md|csv)$/i.test(file.name) || file.size > INPUT_LIMITS.documentMaxChars * 4) {
      setFileError('Use a plain-text file (.txt, .md, .csv) under 160 KB. For PDFs, paste the text instead.')
      return
    }
    const text = (await file.text()).slice(0, INPUT_LIMITS.documentMaxChars)
    setDocName(file.name.slice(0, INPUT_LIMITS.documentNameMaxChars))
    setDocText(text)
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = docText.trim()
    onSubmit({
      symbol,
      eventHeadline: eventHeadline.trim() || undefined,
      document: text ? { name: docName.trim() || 'Pasted filing', text } : undefined,
    })
  }

  const sectors = [...new Set(universe.map((c) => c.sector))].sort()

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 rounded-xl border bg-card p-4 md:p-6" aria-describedby={ids.hint}>
      <div className="flex flex-col gap-2">
        <label htmlFor={ids.symbol} className="text-sm font-medium">
          Company ({universe.length} NIFTY 50 constituents)
        </label>
        <select id={ids.symbol} value={symbol} onChange={(e) => setSymbol(e.target.value)} className={fieldClass} required>
          {sectors.map((sector) => (
            <optgroup key={sector} label={sector}>
              {universe
                .filter((c) => c.sector === sector)
                .map((c) => (
                  <option key={c.symbol} value={c.symbol}>
                    {c.name} ({c.symbol})
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>

      <details className="group rounded-lg border bg-background p-4">
        <summary className="cursor-pointer text-sm font-medium">Optional: add a filing or a market event to check</summary>
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor={ids.event} className="text-sm font-medium">
              Market event you heard about
            </label>
            <input
              id={ids.event}
              value={eventHeadline}
              onChange={(e) => setEventHeadline(e.target.value)}
              maxLength={INPUT_LIMITS.eventHeadlineMaxChars}
              placeholder="e.g. RBI raises repo rate by 50 basis points"
              className={fieldClass}
            />
            <p className="text-sm leading-relaxed text-muted-foreground">
              It is used only if at least two trusted news outlets confirm it in the last 7 days.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor={ids.doc} className="flex items-center gap-2 text-sm font-medium">
              <FileTextIcon className="size-4" aria-hidden="true" />
              Filing or annual-report text
            </label>
            <textarea
              id={ids.doc}
              value={docText}
              onChange={(e) => setDocText(e.target.value)}
              maxLength={INPUT_LIMITS.documentMaxChars}
              rows={5}
              placeholder="Paste text from a results filing, investor presentation or annual report."
              className={fieldClass}
            />
            <div className="flex flex-col gap-1">
              <label htmlFor={ids.file} className="text-sm text-muted-foreground">
                Or upload a text file
              </label>
              <input
                id={ids.file}
                type="file"
                accept=".txt,.md,.csv,text/plain"
                onChange={(e) => handleFile(e.target.files?.[0])}
                className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-sm file:font-medium file:text-secondary-foreground"
              />
              {fileError && (
                <p role="alert" className="text-sm text-destructive">
                  {fileError}
                </p>
              )}
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Documents are scanned for hidden instructions. Anything that tries to steer the AI is excluded.
            </p>
          </div>
        </div>
      </details>

      <div className="flex flex-col items-start gap-3 md:flex-row md:items-center md:justify-between">
        <p id={ids.hint} className="text-sm leading-relaxed text-muted-foreground">
          A run takes 20–60 seconds: live data, three analysts, citation checks, then the judge.
        </p>
        <Button type="submit" size="lg" disabled={busy || !symbol} aria-busy={busy}>
          <SearchIcon aria-hidden="true" />
          {busy ? 'Researching…' : 'Run research'}
        </Button>
      </div>
    </form>
  )
}
