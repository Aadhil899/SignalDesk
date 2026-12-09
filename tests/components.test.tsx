// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createElement } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DebateView } from '@/components/desk/debate-view'
import { EvidencePanel } from '@/components/desk/evidence-panel'
import { ForecastCard } from '@/components/desk/forecast-card'
import { PortfolioPanel, PortfolioResultView } from '@/components/desk/portfolio-panel'
import { ReportView } from '@/components/desk/report-view'
import { ResearchDesk } from '@/components/desk/research-desk'
import { ResearchForm } from '@/components/desk/research-form'
import { StageProgress } from '@/components/desk/stage-progress'
import { UNIVERSE } from '@/lib/universe'
import { expectNoAxeViolations } from './helpers/axe'
import { samplePortfolio, sampleReport } from './helpers/report'

beforeEach(() => {
  // jsdom has no layout engine, so scrolling/focus helpers are stubbed.
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => vi.unstubAllGlobals())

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
    expect(screen.getByText(/Specific and recent\./).textContent).toMatch(/Judge's note/)
    expect(container.querySelector('[title]')).toBeNull()
  })

  it('labels removed claims for screen readers', () => {
    render(<DebateView debate={sampleReport.debate} verdict={sampleReport.verdict} sources={sampleReport.sources} />)
    const removed = screen.getByText('Profit doubled.').closest('li')!
    expect(within(removed).getByText(/Removed claim:/).className).toContain('sr-only')
    expect(screen.getByText('1 claim removed')).toBeTruthy()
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
})

describe('forecast card', () => {
  it('shows the probability, calibration note and warnings', () => {
    render(<ForecastCard report={sampleReport} />)
    expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe('58')
    expect(screen.getByText(/Pulled toward 50%/)).toBeTruthy()
    expect(screen.getByText('News feed was unavailable.')).toBeTruthy()
  })

  it('describes an unconfirmed event', () => {
    const report = {
      ...sampleReport,
      event: { headline: 'RBI news', status: 'unverified' as const, corroboratingPublishers: [], explanation: '' },
    }
    render(<ForecastCard report={report} />)
    expect(screen.getByText(/Event not confirmed: RBI news/)).toBeTruthy()
  })
})

describe('portfolio stress numbers (regression: shown 100x too small)', () => {
  it('renders the impact fraction as a percentage next to the rupee impact', () => {
    render(<PortfolioResultView result={samplePortfolio} />)
    expect(screen.getByText(/-2\.2%/)).toBeTruthy()
    expect(screen.getByText(/-20\.0%/)).toBeTruthy()
    expect(screen.queryByText(/-0\.0%/)).toBeNull()
  })

  it('marks failed checks for screen readers', () => {
    render(<PortfolioResultView result={samplePortfolio} />)
    expect(screen.getByText('Fail:')).toBeTruthy()
    expect(screen.getByText('Pass:')).toBeTruthy()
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
