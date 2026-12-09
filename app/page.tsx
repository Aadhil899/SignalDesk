import { ResearchDesk } from '@/components/desk/research-desk'
import { SiteHeader } from '@/components/desk/site-header'
import { DISCLAIMER, FORECAST, RISK_LIMITS } from '@/lib/config'
import { UNIVERSE } from '@/lib/universe'

export default function Home() {
  return (
    <>
      <a
        href="#desk"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to research desk
      </a>
      <SiteHeader />
      <main id="desk" className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 md:px-6 md:py-12">
        <section aria-labelledby="intro-heading" className="flex max-w-3xl flex-col gap-3">
          <h1 id="intro-heading" className="text-balance text-3xl font-semibold tracking-tight md:text-4xl">
            Research a stock the way a professional desk would — with every claim cited.
          </h1>
          <p className="text-pretty leading-relaxed text-muted-foreground">
            A bull, a bear and a quant analyst argue from live prices, news and any filing you add. Claims that don&apos;t match their
            source are thrown out. A judge then estimates the chance the stock beats the {FORECAST.benchmarkName} over{' '}
            {FORECAST.horizonLabel}, and a risk engine sizes a{' '}
            {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
              RISK_LIMITS.startingCapital,
            )}{' '}
            paper portfolio inside strict limits.
          </p>
        </section>
        <ResearchDesk universe={UNIVERSE} />
      </main>
      <footer className="border-t bg-card">
        <p className="mx-auto max-w-6xl px-4 py-6 text-sm leading-relaxed text-muted-foreground md:px-6">{DISCLAIMER}</p>
      </footer>
    </>
  )
}
