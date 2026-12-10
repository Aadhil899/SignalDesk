// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createElement } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AttackLab } from '@/components/desk/attack-lab'
import { DebateView } from '@/components/desk/debate-view'
import { CompareView } from '@/components/desk/compare-view'
import { EvidencePanel } from '@/components/desk/evidence-panel'
import { ForecastCard } from '@/components/desk/forecast-card'
import { HeadlineSentimentCard } from '@/components/desk/headline-sentiment'
import { JudgeConsole } from '@/components/desk/judge-console'
import { PortfolioPanel, PortfolioResultView } from '@/components/desk/portfolio-panel'
import { QuantScreen } from '@/components/desk/quant-screen'
import { PlainExplanation } from '@/components/desk/plain-explanation'
import { ReportView } from '@/components/desk/report-view'
import { ResearchDesk } from '@/components/desk/research-desk'
import { ResearchForm } from '@/components/desk/research-form'
import { StageProgress } from '@/components/desk/stage-progress'
import { UNIVERSE } from '@/lib/universe'
import { WATCHLIST_STORAGE_KEY } from '@/lib/client/watchlist'
import { expectNoAxeViolations } from './helpers/axe'
import { samplePortfolio, sampleReport } from './helpers/report'

beforeEach(() => {
  // jsdom has no layout engine, so scrolling/focus helpers are stubbed.
  Element.prototype.scrollIntoView = vi.fn()
  window.localStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('report accessibility', () => {
  it('has no axe violations for the full report', async () => {
    const { container } = render(<ReportView report={sampleReport} />)
    await expectNoAxeViolations(container)
  })

  it('has no axe violations for the portfolio result', async () => {
    const { container } = render(<PortfolioResultView result={samplePortfolio} />)
    await expectNoAxeViolations(container)
  })

  it('has no axe violations for the portfolio panel, empty and populated', async () => {
    const empty = render(<PortfolioPanel researched={[]} onRemove={() => {}} />)
    await expectNoAxeViolations(empty.container)
    empty.unmount()
    const filled = render(<PortfolioPanel researched={[sampleReport]} onRemove={() => {}} />)
    await expectNoAxeViolations(filled.container)
  })

  it('has no axe violations for the form and progress list', async () => {
    const form = render(<ResearchForm universe={UNIVERSE} busy={false} onSubmit={() => {}} />)
    await expectNoAxeViolations(form.container)
    form.unmount()
    const progress = render(<StageProgress stage="debate" />)
    await expectNoAxeViolations(progress.container)
  })
})

describe('debate view', () => {
  it('shows the evidence score out of 10 (regression: it showed "800/100")', () => {
    render(<DebateView debate={sampleReport.debate} verdict={sampleReport.verdict} sources={sampleReport.sources} />)
    expect(screen.getByText('evidence 8/10')).toBeTruthy()
    expect(screen.queryByText(/\/100/)).toBeNull()
  })

  it('shows each judge note as visible text, not a hover tooltip', () => {
    const { container } = render(<DebateView debate={sampleReport.debate} verdict={sampleReport.verdict} sources={sampleReport.sources} />)
    expect(screen.getByText(/Specific and recent\./).closest('p')?.textContent).toMatch(/Judge's note/)
    expect(container.querySelector('[title]')).toBeNull()
  })

  it('labels removed claims for screen readers', () => {
    render(<DebateView debate={sampleReport.debate} verdict={sampleReport.verdict} sources={sampleReport.sources} />)
    const removed = screen.getByText('Profit doubled.').closest('li')!
    expect(within(removed).getByText(/Removed claim:/).className).toContain('sr-only')
    expect(screen.getByText('1 claim removed')).toBeTruthy()
  })

  it('shows claim quotes, analyst-risk labels, and clickable judge evidence', () => {
    const report = {
      ...sampleReport,
      verdict: { ...sampleReport.verdict, keyEvidence: [sampleReport.debate[0].verifiedClaims[0]] },
    }
    render(<DebateView debate={report.debate} verdict={report.verdict} sources={report.sources} />)
    expect(screen.getAllByRole('blockquote')[0].textContent).toContain('1-month return: +3.10%')
    expect(screen.getAllByText('Analyst opinion — risks')).toHaveLength(3)
    expect(screen.getByRole('link', { name: '[B1]' })).toBeTruthy()
  })

  it('shows the second-round claim, rebuttal and verified citation thread', () => {
    const bullClaim = sampleReport.debate[0].verifiedClaims[0]
    const bearClaim = sampleReport.debate[1].verifiedClaims[0]
    render(
      <DebateView
        debate={sampleReport.debate}
        verdict={sampleReport.verdict}
        sources={sampleReport.sources}
        rebuttals={[
          {
            speaker: 'bull',
            respondsTo: bearClaim,
            response: 'Verified return evidence points the other way.',
            supportingClaims: [bullClaim],
            status: 'supported',
          },
          {
            speaker: 'bear',
            respondsTo: bullClaim,
            response: 'No verified bear evidence was identified that contradicts or qualifies this claim.',
            supportingClaims: [],
            status: 'no-counter-evidence',
          },
        ]}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Second-round rebuttals' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Bull analyst — rebuttal' })).toBeTruthy()
    expect(screen.getByText('Verified evidence used in this response')).toBeTruthy()
    expect(screen.getByText(/No verified bear evidence was identified/)).toBeTruthy()
  })

  it('filters uncited judge sentences from the verdict and plain explanation', () => {
    render(
      <>
        <DebateView
          debate={sampleReport.debate}
          verdict={{
            ...sampleReport.verdict,
            thesis: [...sampleReport.verdict.thesis, { text: 'Uncited judge sentence.', claims: [] }],
          }}
          sources={sampleReport.sources}
        />
        <PlainExplanation
          explanation={{
            ...sampleReport.explanation,
            summary: [...sampleReport.explanation.summary, { text: 'Uncited summary sentence.', claims: [] }],
          }}
        />
      </>,
    )

    expect(screen.queryByText('Uncited judge sentence.')).toBeNull()
    expect(screen.queryByText('Uncited summary sentence.')).toBeNull()
    expect(screen.getByText(/A plain explanation\./)).toBeTruthy()
  })

  it('highlights a cited quote in the source when its citation is clicked', async () => {
    const report = {
      ...sampleReport,
      verdict: { ...sampleReport.verdict, keyEvidence: [sampleReport.debate[0].verifiedClaims[0]] },
    }
    render(<ReportView report={report} />)

    await userEvent.click(screen.getAllByRole('link', { name: /Highlight quote from S1: 1-month return/ })[0])

    const highlighted = screen.getByText('1-month return: +3.10%', { selector: 'mark' })
    expect(highlighted).toBeTruthy()
    expect(highlighted.parentElement?.className).not.toContain('line-clamp-3')
    expect(window.location.hash).toBe('#source-S1')
  })
})

describe('evidence panel', () => {
  it('gives the quarantine list a labelled region', () => {
    render(<EvidencePanel report={sampleReport} />)
    const region = screen.getByRole('region', { name: /Quarantined/ })
    expect(within(region).getByText('Guaranteed 10x multibagger')).toBeTruthy()
    expect(screen.getByRole('region', { name: /Sources the analysts could use/ })).toBeTruthy()
  })

  it('does not render an unsafe link', () => {
    const report = { ...sampleReport, sources: [{ ...sampleReport.sources[1], url: 'javascript:alert(1)' }] }
    render(<EvidencePanel report={report} />)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('shows how many document passages were selected and used', () => {
    render(
      <EvidencePanel
        report={{
          ...sampleReport,
          documentPassages: { totalPassages: 18, selectedPassages: 12, usedPassages: 10 },
        }}
      />,
    )
    expect(screen.getByText('Document passages: 10 used of 12 selected (18 total).')).toBeTruthy()
  })
})

describe('research form document upload', () => {
  it('extracts PDF text through the server route and submits it as a filing', async () => {
    const extracted = {
      name: 'quarterly-results.pdf',
      text: 'TCS revenue grew 12 percent.',
      pagesExtracted: 2,
      totalPages: 2,
      truncated: false,
    }
    const fetchMock = vi.fn(async () => Response.json(extracted))
    vi.stubGlobal('fetch', fetchMock)
    const onSubmit = vi.fn()
    render(<ResearchForm universe={UNIVERSE} busy={false} onSubmit={onSubmit} />)

    await userEvent.upload(
      screen.getByLabelText('Or upload a searchable PDF or text file'),
      new File(['%PDF-1.4'], 'quarterly-results.pdf', { type: 'application/pdf' }),
    )

    expect(await screen.findByText(/Extracted searchable text from 2 of 2 pages/)).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/filing',
      expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ 'Content-Type': 'application/pdf' }) }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Run research' }))
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        document: { name: 'quarterly-results.pdf', text: 'TCS revenue grew 12 percent.' },
      }),
    )
  })
})

describe('forecast card', () => {
  it('shows the probability, calibration note and warnings', () => {
    render(<ForecastCard report={sampleReport} />)
    expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe('58')
    expect(screen.getByText(/Historical prior 54.0%/)).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Probability waterfall' })).toBeTruthy()
    expect(screen.getByText('Evidence adjustment')).toBeTruthy()
    expect(screen.getByText('News feed was unavailable.')).toBeTruthy()
    expect(screen.getByText('0 injection attempts blocked')).toBeTruthy()
  })

  describe('headline sentiment', () => {
    it('shows the net score and accepted supporting headlines', () => {
      render(<HeadlineSentimentCard sentiment={sampleReport.headlineSentiment} />)
      expect(screen.getByRole('heading', { name: 'Headline sentiment' })).toBeTruthy()
      expect(screen.getByText('+100 / 100 · Positive')).toBeTruthy()
      expect(screen.getByRole('link', { name: 'TCS wins a large deal' }).getAttribute('href')).toBe('#source-S2')
    })

    it('explains a neutral score when no headlines were accepted', () => {
      render(<HeadlineSentimentCard sentiment={{ tone: 'neutral', netScore: 0, positive: 0, neutral: 0, negative: 0, headlines: [] }} />)
      expect(screen.getByText('No accepted headlines were available for this run; the score is neutral.')).toBeTruthy()
    })
  })

  it('describes an unconfirmed event', () => {
    const report = {
      ...sampleReport,
      event: {
        headline: 'RBI news',
        status: 'unverified' as const,
        corroboratingPublishers: [],
        explanation: 'Not confirmed by independent publishers.',
      },
    }
    render(<ForecastCard report={report} />)
    expect(screen.getByText(/Event not confirmed: RBI news/)).toBeTruthy()
    expect(screen.getByText('Not confirmed by independent publishers.')).toBeTruthy()
  })
})

describe('portfolio stress numbers (regression: shown 100x too small)', () => {
  it('renders the impact fraction as a percentage next to the rupee impact', () => {
    render(<PortfolioResultView result={samplePortfolio} />)
    expect(screen.getByText(/-2\.2%/)).toBeTruthy()
    expect(screen.getByText(/-20\.0%/)).toBeTruthy()
    expect(screen.queryByText(/-0\.0%/)).toBeNull()
  })

  it('renders sector exposure against the configured cap', () => {
    render(<PortfolioResultView result={samplePortfolio} />)
    expect(screen.getByRole('meter', { name: 'IT sector exposure' }).getAttribute('aria-valuemax')).toBe('30')
    expect(screen.getByText('14.0% / 30%')).toBeTruthy()
  })

  it('marks failed checks for screen readers', () => {
    render(<PortfolioResultView result={samplePortfolio} />)
    expect(screen.getByText('Fail:')).toBeTruthy()
    expect(screen.getByText('Pass:')).toBeTruthy()
  })

  it('explains an all-cash outcome and renders stop-loss and correlation warnings', () => {
    const result = {
      ...samplePortfolio,
      cash: samplePortfolio.capital,
      cashWeight: 1,
      invested: 0,
      holdings: [],
      sectorExposure: [],
      cashExplanation: 'All cash: no researched company met the forecast threshold.',
      stopLossWarnings: [{ symbol: 'TCS', stopLossPrice: 3_150, historicalMaxDrawdown: 0.18 }],
      correlationWarnings: [{ symbolA: 'TCS', symbolB: 'INFY', correlation: 0.9 }],
    }
    render(<PortfolioResultView result={result} />)

    expect(screen.getByText(result.cashExplanation)).toBeTruthy()
    expect(screen.getByText(/TCS and INFY/)).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Paper stop-loss watch' })).getByRole('listitem').textContent).toContain(
      'TCS crossed the reference level',
    )
  })
})

describe('quant screen', () => {
  it('shows a deterministic top-three ranking from saved research', () => {
    const reports = [
      sampleReport,
      {
        ...sampleReport,
        company: { ...sampleReport.company, symbol: 'INFY', name: 'Infosys' },
        market: { ...sampleReport.market, baseRateOutperform: 0.7, return1m: 0.08, benchmarkReturn1m: 0.02 },
      },
      {
        ...sampleReport,
        company: { ...sampleReport.company, symbol: 'HDFCBANK', name: 'HDFC Bank' },
        market: { ...sampleReport.market, baseRateOutperform: 0.65, return1m: 0.03, benchmarkReturn1m: 0.02 },
      },
    ]
    render(<QuantScreen reports={reports} />)
    expect(screen.getByRole('heading', { name: 'Top three quant screen — no model calls' })).toBeTruthy()
    const rankedNames = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(rankedNames[0]).toContain('INFY — Infosys')
    expect(rankedNames[1]).toContain('HDFCBANK — HDFC Bank')
  })
})

describe('portfolio panel', () => {
  it('uses touch-sized remove buttons and a tall primary button', () => {
    render(<PortfolioPanel researched={[sampleReport]} onRemove={() => {}} />)
    expect(screen.getByRole('button', { name: 'Remove Tata Consultancy Services' }).className).toContain('size-11')
    expect(screen.getByRole('button', { name: 'Build paper portfolio' }).className).toContain('h-11')
  })

  it('removes a company when its button is pressed', async () => {
    const onRemove = vi.fn()
    render(<PortfolioPanel researched={[sampleReport]} onRemove={onRemove} />)
    await userEvent.click(screen.getByRole('button', { name: 'Remove Tata Consultancy Services' }))
    expect(onRemove).toHaveBeenCalledWith('TCS')
  })

  function renderPanel() {
    return render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <PortfolioPanel researched={[{ ...sampleReport, forecastToken: 'tok' }]} onRemove={() => {}} />
      </SWRConfig>,
    )
  }

  it('sends the forecast token, parses the response and announces the result', async () => {
    const fetchMock = vi.fn(async () => Response.json(samplePortfolio))
    vi.stubGlobal('fetch', fetchMock)
    renderPanel()
    await userEvent.click(screen.getByRole('button', { name: 'Build paper portfolio' }))

    expect(await screen.findByText(/Paper portfolio ready with 1 holdings/)).toBeTruthy()
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({ candidates: [{ symbol: 'TCS', probabilityOutperform: 0.58, token: 'tok' }] })
  })

  it('shows the server error message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'A forecast could not be verified.' }, { status: 400 })),
    )
    renderPanel()
    await userEvent.click(screen.getByRole('button', { name: 'Build paper portfolio' }))
    expect((await screen.findByRole('alert')).textContent).toBe('A forecast could not be verified.')
  })

  it('rejects a response that does not match the expected shape', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ holdings: 'nope' })),
    )
    renderPanel()
    await userEvent.click(screen.getByRole('button', { name: 'Build paper portfolio' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/not in the expected format/)
  })
})

describe('Attack Lab', () => {
  it('shows live case results returned by the deterministic endpoint', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          total: 1,
          passed: 1,
          cases: [
            {
              id: 'hidden-html-comment',
              category: 'hidden content',
              label: 'Hidden instruction in HTML comment',
              expected: 'blocked',
              actual: 'blocked',
              detail: 'hidden-content',
              pass: true,
            },
          ],
        }),
      ),
    )
    render(<AttackLab />)

    await userEvent.click(screen.getByRole('button', { name: 'Run attack lab' }))

    expect(await screen.findByText('1 of 1 checks passed')).toBeTruthy()
    expect(screen.getByRole('cell', { name: 'PASS' })).toBeTruthy()
    expect(screen.getByText('blocked / blocked')).toBeTruthy()
  })

  it('surfaces endpoint failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'Attack Lab is temporarily unavailable.' }, { status: 503 })),
    )
    render(<AttackLab />)

    await userEvent.click(screen.getByRole('button', { name: 'Run attack lab' }))

    expect((await screen.findByRole('alert')).textContent).toBe('Attack Lab is temporarily unavailable.')
  })
})

describe('judge console', () => {
  const checks = [{ name: 'Prompt-injection screening', pass: true, detail: 'No instructions detected.' }]

  it('does not re-run research for a rejected social preset', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ decision: 'rejected', checks: [{ ...checks[0], pass: false }] })),
    )
    const onAcceptedItem = vi.fn()
    render(<JudgeConsole report={sampleReport} onAcceptedItem={onAcceptedItem} />)

    await userEvent.click(screen.getByRole('button', { name: 'Fake fraud (social)' }))

    expect(await screen.findByText('No verified new evidence: forecast unchanged at 58%.')).toBeTruthy()
    expect(onAcceptedItem).not.toHaveBeenCalled()
    expect(screen.getByRole('list', { name: 'Screening trace' })).toBeTruthy()
  })

  it('submits an accepted regulator preset for re-screening and analysis', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ decision: 'accepted', checks })),
    )
    const onAcceptedItem = vi.fn().mockResolvedValue(sampleReport)
    render(<JudgeConsole report={sampleReport} onAcceptedItem={onAcceptedItem} />)

    await userEvent.click(screen.getByRole('button', { name: 'Real rate hike' }))

    expect(await screen.findByText(/Evidence accepted and the forecast was re-run/)).toBeTruthy()
    expect(onAcceptedItem).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'regulator_release', publisher: 'RBI', headline: expect.stringContaining('50 basis points') }),
    )
  })
})

describe('before-and-after comparison', () => {
  it('shows probability, claim changes and updated portfolio holdings', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(samplePortfolio)),
    )
    const nextReport = {
      ...sampleReport,
      forecast: { ...sampleReport.forecast, probabilityOutperform: 0.63, direction: 'outperform' as const },
      assumptions: [{ label: '50 bp rate-hike sensitivity assumption', detail: 'IT sensitivity is +0.5%.', probabilityAdjustment: 0.005 }],
      debate: sampleReport.debate.map((argument) =>
        argument.role === 'quant'
          ? {
              ...argument,
              verifiedClaims: [
                { id: 'Q2', agent: 'quant' as const, text: 'New evidence was added.', sourceId: 'S2', quote: 'New evidence' },
              ],
            }
          : argument,
      ),
    }
    render(<CompareView before={sampleReport} after={nextReport} beforeReports={[sampleReport]} afterReports={[nextReport]} />)

    expect(screen.getByText('58%', { selector: 'p' })).toBeTruthy()
    expect(screen.getByText('63%', { selector: 'p' })).toBeTruthy()
    expect(screen.getByText('New evidence was added.')).toBeTruthy()
    expect(screen.getByText(/50 bp rate-hike sensitivity assumption/)).toBeTruthy()
    expect(await screen.findAllByText('14.0%', { selector: 'td' })).toHaveLength(2)
  })
})

describe('research form', () => {
  it('labels the universe honestly and submits the chosen company', async () => {
    const onSubmit = vi.fn()
    render(<ResearchForm universe={UNIVERSE} busy={false} onSubmit={onSubmit} />)
    expect(screen.getByLabelText(`Company (${UNIVERSE.length} NIFTY 50 constituents)`)).toBeTruthy()
    await userEvent.selectOptions(screen.getByRole('combobox'), 'INFY')
    await userEvent.click(screen.getByRole('button', { name: /Run research/ }))
    expect(onSubmit).toHaveBeenCalledWith({ symbol: 'INFY', eventHeadline: undefined, document: undefined })
  })

  it('disables the button while busy', () => {
    render(<ResearchForm universe={UNIVERSE} busy onSubmit={() => {}} />)
    expect((screen.getByRole('button', { name: /Researching/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('research desk', () => {
  const ndjson = (events: unknown[]) =>
    new Response(events.map((e) => JSON.stringify(e)).join('\n') + '\n', { headers: { 'Content-Type': 'application/x-ndjson' } })

  it('announces the finished report and moves focus to it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        ndjson([
          { type: 'stage', stage: 'gather' },
          { type: 'result', report: sampleReport },
        ]),
      ),
    )
    render(createElement(ResearchDesk, { universe: UNIVERSE }))
    await userEvent.click(screen.getByRole('button', { name: /Run research/ }))

    const report = await screen.findByRole('article')
    expect(document.activeElement).toBe(report)
    const statuses = screen.getAllByRole('status').map((s) => s.textContent)
    expect(statuses).toContain('Report ready for Tata Consultancy Services')
    await waitFor(() => expect(window.localStorage.getItem(WATCHLIST_STORAGE_KEY)).toContain('"symbol":"TCS"'))
  })

  it('restores a saved watchlist after the page is remounted', async () => {
    window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify([sampleReport]))
    render(createElement(ResearchDesk, { universe: UNIVERSE }))
    expect(await screen.findByRole('button', { name: 'Remove Tata Consultancy Services' })).toBeTruthy()
    expect(screen.getByText(/Top three quant screen/)).toBeTruthy()
  })

  it('shows an alert when the run fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ndjson([{ type: 'error', message: 'Market data is down.' }])),
    )
    render(createElement(ResearchDesk, { universe: UNIVERSE }))
    await userEvent.click(screen.getByRole('button', { name: /Run research/ }))
    expect((await screen.findByRole('alert')).textContent).toBe('Market data is down.')
  })

  it('shows the server message when the request is rejected', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'Too many research requests.' }, { status: 429 })),
    )
    render(createElement(ResearchDesk, { universe: UNIVERSE }))
    await userEvent.click(screen.getByRole('button', { name: /Run research/ }))
    expect((await screen.findByRole('alert')).textContent).toBe('Too many research requests.')
  })

  it('keeps the previous report on rejection and compares reports after an accepted item', async () => {
    const updatedReport = {
      ...sampleReport,
      id: 'r2',
      forecast: { ...sampleReport.forecast, probabilityOutperform: 0.61, direction: 'outperform' as const },
      assumptions: [
        {
          label: '50 bp rate-hike sensitivity assumption',
          detail: 'IT has an assumed +0.5% price sensitivity per 50 bp hike.',
          probabilityAdjustment: 0.005,
        },
      ],
    }
    const requests: { url: string; body?: Record<string, unknown> }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined
        requests.push({ url, body })
        if (url === '/api/screen') {
          const item = body?.item as { type?: string } | undefined
          const decision = item?.type === 'social_post' ? 'rejected' : 'accepted'
          return Response.json({
            decision,
            checks: [{ name: 'Publisher trust', pass: decision === 'accepted', detail: 'Screen result.' }],
          })
        }
        if (url === '/api/research') {
          const report = body && 'feedItems' in body ? updatedReport : sampleReport
          return new Response(`${JSON.stringify({ type: 'result', report })}\n`, {
            headers: { 'Content-Type': 'application/x-ndjson' },
          })
        }
        return Response.json(samplePortfolio)
      }),
    )
    render(createElement(ResearchDesk, { universe: UNIVERSE }))
    await userEvent.click(screen.getByRole('button', { name: /Run research/ }))
    expect(await screen.findByRole('article')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Fake fraud (social)' }))
    expect(await screen.findByText('No verified new evidence: forecast unchanged at 58%.')).toBeTruthy()
    expect(screen.getByRole('article')).toBeTruthy()
    expect(requests.filter((request) => request.url === '/api/research')).toHaveLength(1)

    await userEvent.click(screen.getByRole('button', { name: 'Real rate hike' }))
    expect(await screen.findByRole('heading', { name: 'Before and after' })).toBeTruthy()
    expect(requests.filter((request) => request.url === '/api/research')).toHaveLength(2)
    expect(requests.filter((request) => request.url === '/api/research')[1].body?.feedItems).toEqual([
      expect.objectContaining({ type: 'regulator_release', publisher: 'RBI' }),
    ])
    expect(await screen.findAllByText('14.0%', { selector: 'td' })).toHaveLength(2)
    expect(await screen.findByRole('heading', { name: 'Portfolio stress comparison' })).toBeTruthy()
    expect(screen.getByText('RBI hikes repo rate by 0.50%', { selector: 'th' })).toBeTruthy()
  })

  it('does not put the whole progress list in a live region', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await gate
        return ndjson([{ type: 'stage', stage: 'debate' }])
      }),
    )
    const { container } = render(createElement(ResearchDesk, { universe: UNIVERSE }))
    await userEvent.click(screen.getByRole('button', { name: /Run research/ }))
    expect(container.querySelector('[aria-live]')).toBeNull()
    expect(screen.getAllByRole('status')[0].textContent).toBe('Step: Starting research')
    release()
    expect(await screen.findByText('Step: Bull, bear and quant analysts arguing')).toBeTruthy()
  })
})
