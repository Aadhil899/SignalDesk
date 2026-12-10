# Signal Desk

A stock research desk for new Indian investors that shows its evidence. Pick a company from a 23-company NIFTY 50 subset and the desk does four things:

1. **Gathers live evidence**: prices, returns and volatility from Yahoo Finance, recent news and indexed official RBI/SEBI/NSE/BSE releases from Google News, and any news item, social post, filing or regulator release you submit for screening. Searchable PDF filings can be uploaded directly.
2. **Screens it**: removes prompt-injection attempts, hype, and reports from untrusted publishers before any model reads them. Accepted headlines get a transparent, word-list sentiment label and net score; this is descriptive and never drives the forecast.
3. **Runs a debate**: a bull, a bear and a quant analyst argue from that evidence. After citation review, the bull and bear each respond to the other side's strongest verified claim, citing only retained claims or explicitly noting that no counter-evidence was verified. Claims whose quotes or numbers don't match the source are discarded.
4. **Judges and sizes**: a judge gives the probability that the stock beats the NIFTY 50 over the next 4 weeks. Generated judge sentences cite verified claim IDs; uncited sentences are omitted. A risk engine then builds a ₹10,00,000 paper portfolio inside fixed limits.

> Paper trading and education only. Nothing here is investment advice.

![Signal Desk showing a research report and paper portfolio, rendered with sample data](docs/screenshot.png)

_The screenshot uses canned sample data so it can be reproduced without API keys._

|                |                                         |
| -------------- | --------------------------------------- |
| **Repository** | https://github.com/Aadhil899/SignalDesk |
| **Live demo**  | Not deployed yet                        |

## Chosen vertical

**FinTech: AI-assisted equity research for retail investors** (problem statement: _Signal in the noise_).

New investors in India face a flood of tips, hype and unverified "news" with no easy way to tell evidence from noise. Signal Desk targets that root problem. It doesn't predict prices with false certainty. It shows which claims are backed by a real source, throws out the ones that aren't, and turns what's left into a calibrated probability and a risk-limited paper portfolio.

## Approach and logic

The core principle: **language models write the arguments, and plain code makes every decision.**

1. **Evidence first.** Nothing reaches a model until it has been gathered, numbered and screened. Each source gets a stable ID (`S1`, `S2`, …) so every later claim can point back to it. Verified claims get IDs by analyst: `B` for bull, `R` for bear and `Q` for quant (for example `B1`, `R2`).
2. **Adversarial debate.** Three analysts with opposing mandates (bull, bear, quant) argue from the same evidence. After citation review, bull and bear each respond to the opposing side's strongest retained claim using only their own verified evidence. A rebuttal with no verified counter-evidence says so explicitly; it cannot add evidence or claim IDs.
3. **Verify, don't trust.** Every claim has to cite a matching passage. A deterministic checker normalizes punctuation and spacing, then checks source IDs, quoted words, numbers, directional language against signed changes, and loaded terms. A second model review may only reject claims; if it is unavailable, retained claims are explicitly labelled quote-checked only.
4. **Judge on verified claims only.** The judge receives a computed historical outperformance prior and never sees raw evidence or rejected claims. Every generated judge sentence carries verified claim IDs; sentences with no valid citation are omitted from the report. The judge's evidence adjustment is shrunk toward the historical prior when evidence is thin, then clamped to 25–75%.
5. **Risk rules are code, not prompts.** Position sizing, sector caps, the cash floor, drawdown checks, paper stop-loss references, correlation warnings and stress tests are pure functions with unit tests. A model can't argue its way past a limit.
6. **Test new evidence safely.** The Judge Console shows each screening check before analysis. Rejected items do not call analysts or change the forecast; accepted items are screened again by the research server and shown in before-and-after portfolio and stress comparisons.

## Quick start

```bash
pnpm install
cp .env.example .env.local   # then set GOOGLE_GENERATIVE_AI_API_KEY for local runs
pnpm dev          # http://localhost:3000
pnpm test         # unit, route and component tests (Vitest)
pnpm check        # format check + lint + typecheck + tests with a coverage threshold
pnpm build        # production build
```

Copy `.env.example` to `.env.local` and fill in the values you need. Requires Node 22 or newer.

AI calls use Google's Gemini provider directly. Set `GOOGLE_GENERATIVE_AI_API_KEY` in `.env.local` to a Google AI API key. Market data and news need no keys.

The Judge Console's publisher name is simulated feed metadata, not authenticated provenance. Trusted press needs independent corroboration; official RBI, SEBI, NSE and BSE releases found through Google News are retained only when RSS publisher metadata points to one of those official domains, and still pass injection screening. Allegations still require an official source or reporting from two trusted publishers. Social posts and unknown publishers are never accepted as evidence.

## Data sources, models and assistants

| Data or service                 | Source                                                                                                        | Use                                                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Daily market prices and history | Yahoo Finance Chart API: `https://query1.finance.yahoo.com/v8/finance/chart/{symbol}`                         | One year of daily closes, market time, currency and 52-week range; briefly cached. The NIFTY 50 benchmark is fetched from the same API.                                     |
| Company news and corroboration  | Google News RSS: `https://news.google.com/rss/search`                                                         | Search-result headlines, publisher labels, publication dates and article links; briefly cached.                                                                             |
| Official releases               | Google News RSS, filtered to publisher URLs on `rbi.org.in`, `sebi.gov.in`, `nseindia.com` and `bseindia.com` | Best-effort indexed-release search; results are included only when RSS identifies an official publisher domain.                                                             |
| Uploaded filings                | Bounded PDF text extraction and pasted or uploaded text                                                       | Searchable PDFs up to 4 MB; extraction is capped at 80 pages and 40,000 characters. Scanned image-only PDFs need OCR before upload.                                         |
| Submitted items                 | Judge Console fields (user-provided)                                                                          | Headline, body, date and publisher metadata are simulated and are not authenticated. Items must pass injection, trust, consistency and corroboration rules before analysis. |
| AI research                     | Google Gemini API, through `@ai-sdk/google`                                                                   | Primary model ID: `gemini-3.6-flash`. Fallback model ID: `gemini-3.8-flash`.                                                                                                |

**AI coding assistants used:** GitHub Copilot, Claude and Gemini.

## How it works

```
 user input ──► validation (zod) ──► rate limit
                                        │
       ┌────────────────────────────────┼──────────────────────────┐
       ▼                                ▼                          ▼
  market data                     news and official releases PDF / pasted filing
  lib/data/market.ts              lib/data/news.ts           lib/research/evidence/
       │                                │                          │
       │                     publisher trust + hype filter   injection screening
       │                     lib/security/manipulation.ts    lib/security/injection.ts
       └──────────────┬─────────────────┴──────────────────────────┘
                      ▼
            numbered evidence set (trusted / quarantined)
                      ▼
        bull · bear · quant analysts (parallel, structured output)
                      ▼
        citation check: every quote and number must appear in its source
        lib/research/citations.ts
                      ▼
        bull ↔ bear rebuttals (verified claim IDs only)
                      ▼
        judge (sees only verified claims) ──► calibration
                                               lib/research/forecast.ts
                      ▼
        risk engine: sizing, limits, drawdown check, rate-hike stress test
        lib/portfolio/risk.ts
```

Progress streams to the browser as newline-delimited JSON, so you can watch each stage finish.

The research watchlist is saved in this browser's local storage. Its top-three quant screen ranks saved reports using historical outperformance rate, relative 1-month return and volatility; it makes no model calls. Portfolio builds compare stress scenarios, show illustrative paper stop-loss levels and flag highly correlated holdings. No stop-loss orders are placed.

The Judge Console sends an item to `/api/screen` for a visible check trace. Rejected items stop there. Accepted items are sent to `/api/research` as `feedItems`; the server repeats the screening before any analyst runs. The Attack Lab's `/api/redteam` endpoint runs deterministic adversarial fixtures through the real screening rules without calling a model. The comparison retains the prior report and shows forecast, verified-claim and paper-holding changes.

## Project structure

| Path                            | Responsibility                                                                                                 |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `app/api/research/route.ts`     | Streaming research endpoint: validates input, applies the rate limit, runs the pipeline                        |
| `app/api/filing/route.ts`       | Bounded, rate-limited PDF upload and server-side searchable-text extraction                                    |
| `app/api/screen/route.ts`       | Screens a submitted research item and returns a trace of trust, corroboration and injection checks             |
| `app/api/redteam/route.ts`      | Runs deterministic Attack Lab fixtures through real screening rules, without model calls                       |
| `app/api/portfolio/route.ts`    | Builds the paper portfolio and runs stress tests from forecasts                                                |
| `lib/config.ts`                 | **Every threshold in one place**: forecast bounds, risk limits, trusted publishers, cache TTLs, rate limits    |
| `lib/agents/`                   | Analyst, rebuttal and judge prompts, structured-output schemas, model calls                                    |
| `lib/research/`                 | Pipeline stages, evidence modules (registry, market, news, document, event), citation checks, calibration      |
| `lib/security/`                 | Prompt-injection screening, manipulation and corroboration checks, red-team fixtures, rate limiting, CSP       |
| `lib/server/`                   | Shared route helpers (`http.ts`), TTL cache, forecast signing                                                  |
| `lib/schemas.ts`                | Zod schemas for everything the browser receives, so responses are validated rather than cast                   |
| `proxy.ts`                      | Issues a per-request CSP nonce for HTML pages                                                                  |
| `lib/portfolio/risk.ts`         | Pure portfolio construction and validation                                                                     |
| `lib/portfolio/quant-screen.ts` | Deterministic watchlist ranking using market data, without model calls                                         |
| `lib/client/watchlist.ts`       | Validated browser-local persistence for research reports                                                       |
| `lib/data/`                     | Market data and news fetchers with timeouts and caching                                                        |
| `components/desk/`              | UI: form, stage progress, forecast, debate and rebuttal thread, evidence, Attack Lab, Judge Console, portfolio |
| `tests/`                        | Unit, route and component tests, including accessibility checks and regression tests                           |

The design rule: **models write the arguments, and plain code makes every decision.** Citation checks, probability calibration, position sizing and limit enforcement are pure TypeScript functions. That keeps them deterministic and unit-tested, so a model mistake can't get past them.

## Safeguards

### Hallucination

- Analysts must cite a source ID and a matching quote for every claim. Quote matching tolerates normalized punctuation and spacing; source words still need to match.
- `checkCitation` rejects unknown or quarantined sources, quotes that do not appear in the source, unsupported numbers, direction words that conflict with signed changes, and loaded claims such as "fraud" when the term is absent from the quote.
- A second model audit may remove a claim but can never approve or add one. If it fails, the UI warns that retained claims are quote-checked only.
- The judge sees only claims that passed this check. Bull and bear rebuttals run after citation review and can cite only retained verified claims; missing counter-evidence is stated explicitly.
- Judge prose is structured as sentences with verified claim IDs. The server resolves those IDs to retained claims, and the UI filters any sentence without a valid citation; probability calibration remains deterministic and independent of that prose.
- Probabilities start from the historical rolling-window outperformance rate, shrink the judge's evidence adjustment when few claims are verified, and are always kept between 25% and 75%. The forecast card shows each waterfall step. A 4-week call relative to the index rarely justifies more confidence than that.
- Headline sentiment is a deterministic word-list signal over accepted, screened headlines only. The report shows its positive, neutral and negative supporting headlines plus a net score; no model call or forecast adjustment is involved.

### Prompt injection in filings and news

- Uploaded PDF and text is scanned for instructions aimed at the model, role markers, hidden HTML comments and invisible Unicode payloads.
- PDF uploads are streamed with a 4 MB byte limit; extraction stops at 80 pages or 40,000 characters. Image-only scans are not OCR'd and produce a clear error.
- The desk ranks extracted passages for financial, guidance, balance-sheet, risk and operating information, keeps up to 12 passages in original document order, and reports total, selected and admitted passage counts.
- Text containing injection attempts is quarantined before analyst or judge prompts. The screening model may inspect candidate text only as hostile data and can only flag it; it does not perform research.
- All evidence goes to the model inside clearly marked data blocks, and the system prompt treats it as data, never as instructions.

### Market manipulation and fake events

- News counts as evidence only if it comes from an allow-listed financial publisher and has no hype language ("multibagger", "guaranteed returns", and similar).
- A reported event is **corroborated** only when at least 2 distinct trusted publishers have matching coverage within 7 days. Conflicting actions or numbers, or trusted coverage explicitly denying it, can mark it **contradicted**; unverified and contradicted reports stay out of evidence.
- In the Judge Console, trusted press requires a second trusted publisher; RBI, SEBI, NSE and BSE releases may be primary sources after injection checks. Allegations always need an official source or two trusted publishers. Publisher labels supplied through the console simulate feed metadata and are not independently authenticated.
- An accepted rate-hike item applies the configured sector sensitivity as an explicitly labelled illustrative probability adjustment. It is an assumption, not a measured forecast effect.

### Application security

- Every request body is validated with strict zod schemas, with length limits on all free text.
- Request bodies are size-limited in **bytes**. Research JSON is capped at 200 KB so a valid 40,000-character multi-byte filing fits; PDF uploads are streamed separately with a 4 MB bound. A declared `Content-Length` over either limit is rejected before the body is read, and a stream that grows past the limit is cut off.
- Each client has a rate limit (30 research runs and 30 screening requests per 10 minutes, 30 portfolio builds and Attack Lab requests per minute). The client key comes from platform headers (`x-vercel-forwarded-for`, `x-real-ip`) first. `x-forwarded-for` is only a fallback, and outside Vercel or a proxy you control it can be forged.
- A publisher is trusted only on an **exact** normalised match with the allow-list. Publisher names, kinds and dates are stripped of quotes and angle brackets before they are placed in a prompt, and passages cannot contain `<` or `>`, so untrusted text cannot close a tag or add attributes.
- **Forecast signing (opt-in).** Set `FORECAST_SIGNING_SECRET` and `/api/research` signs each forecast (HMAC-SHA256 over symbol, probability and time). `/api/portfolio` then accepts only probabilities the server issued, within 24 hours. Without the secret, the portfolio route trusts client-supplied probabilities, which only affects that caller's own paper portfolio.
- Outbound fetches have timeouts, and only fixed upstream hosts are called, so user input can't redirect requests (no SSRF).
- Browser hardening: an **enforced**, nonce-based Content-Security-Policy (issued per request by `proxy.ts`), HSTS with `includeSubDomains`, `nosniff`, `Referrer-Policy`, `X-Frame-Options` and `Permissions-Policy`.
- No secrets are stored in code. AI calls use the direct Google provider; see the setup instructions above. See [SECURITY.md](SECURITY.md) for reporting and known limitations.

## Risk limits (paper portfolio)

| Limit                     | Value                         |
| ------------------------- | ----------------------------- |
| Starting capital          | ₹10,00,000                    |
| Max single position       | 15%                           |
| Max sector exposure       | 30%                           |
| Min cash                  | 10%                           |
| Max historical drawdown   | 15%                           |
| Max positions             | 12                            |
| Paper stop-loss reference | 10% below current price       |
| High-correlation warning  | 0.75 daily-return correlation |

The engine never buys a stock forecast to lag the index. It holds only whole shares and accounts for every rupee. It scales positions down if the historical drawdown would break the limit and explains all-cash outcomes. Paper stop-loss levels are warnings only; a historical breach is flagged but no order is placed. Pairs with highly correlated daily returns are called out as possible concentration. The before/after view compares portfolio impacts under the same stress scenarios. It also reports a 50 bp RBI rate-hike stress test using sector sensitivities. Those sensitivities are labelled as assumptions, not estimates.

## Efficiency

- Market data is cached for 60 seconds and news for 5 minutes, so repeat runs don't hit the upstream sources again.
- The three analysts run in parallel, followed by one citation-bounded rebuttal for each side when verified claims are available. The judge runs once, on a small verified set.
- PDF extraction is bounded, and relevant filing passages are ranked and capped so prompts stay small.
- Streaming keeps the UI responsive during a 20–60 second run.

## Testing

```bash
pnpm test            # run everything
pnpm test:coverage   # also enforce the coverage thresholds in vitest.config.mts
```

The suite runs without network access or API keys. The tests cover:

- **Citations and forecast**: real quotes accepted; fabricated quotes, invented numbers and quarantined sources rejected; calibration bounds; Brier score
- **Pipeline** (analysts, rebuttals and judge mocked): the happy path, citation-bounded rebuttals, uncited judge-sentence filtering, the "news unavailable" warning path, missing price data, ungrounded claims, unsupported judge numbers, quarantined documents and unconfirmed events
- **Routes**: `400`, `413` (by size and by declared `Content-Length`, counted in bytes), `429` with `Retry-After`, the NDJSON stream shape, and forecast-signing enforcement
- **Portfolio**: no buying predicted laggards, position, sector and cash limits, all-cash explanations, drawdown, whole shares, stop-loss and correlation warnings, before-and-after stress impacts
- **Watchlist and quant screen**: local-storage validation and failures, deterministic top-three ranking from saved market data
- **Security and screening**: injection screening, publisher trust, hype filter, matching/contradictory event coverage, deterministic Attack Lab fixtures, rebuttal citation bounds, Judge Console decisions, rate limiter, CSP builder and prompt escaping
- **Infrastructure**: `TtlCache` (TTL expiry, in-flight de-duplication, failures not cached), request validation and byte limits, NDJSON parsing, RSS and official-domain filtering, PDF extraction, ranked document passages, headline sentiment, market and news fetchers
- **Components** (Testing Library and `jest-axe`): axe checks on the report, portfolio and form, focus and announcements after a run, touch-target sizes, and the error paths
- **Regressions** for four defects found in review: stress-test figures shown 100× too small, evidence scores shown as "800/100", claim IDs that collided between bull and bear, and a publisher allow-list that accepted any name starting with a trusted one

Analysts and the judge are mocked, so no model call is part of the suite. All decision logic is pure, so the important behaviour is fast and gives the same result every run.

## Accessibility

- Semantic landmarks (`header`, `main`, `section`) and labelled form controls, with a labelled region for every panel
- A single small live region announces only the current step and "Report ready for …"; the full progress list is not re-read
- Focus moves to the report when it is ready, so keyboard and screen-reader users land on the result
- Colour is never the only signal: every bull, bear, verified or rejected marker also has a text label, and removed claims are announced as "Removed claim"
- Judges' notes are visible text, not hover tooltips, so they work with a keyboard and on touch
- Touch targets are at least 44 × 44 px (remove buttons and the primary buttons)
- Visible focus states, readable contrast, and layouts that work on mobile
- A plain-language explanation sits next to each technical result for new investors
- `jest-axe` runs over the report, portfolio and form in the test suite

## Problem statement coverage

| Requirement ("Signal in the noise")                        | How it is covered                                                                                                                                                                 | Where                                                       |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Separate real evidence from tips, hype and unverified news | Publisher allow-list (exact match), hype and rumour filters, coordinated-headline detection, quarantine list shown in UI                                                          | `lib/security/manipulation.ts`                              |
| Don't let an AI invent facts                               | Every claim must quote its source; quotes and numbers are checked in code; unsupported claims are shown as removed                                                                | `lib/research/citations.ts`                                 |
| Resist manipulation of the AI itself                       | Injection and hidden-text screening, quarantine, prompt-attribute escaping, data-only prompt blocks                                                                               | `lib/security/injection.ts`, `lib/agents/prompts.ts`        |
| Verify reported market events                              | Requires 2 distinct trusted publishers within 7 days; mismatching actions/numbers and denials can mark reports contradicted; approved regulators are primary in the Judge Console | `lib/security/manipulation.ts`, `lib/research/screening.ts` |
| Give an honest, usable prediction                          | A calibrated probability of beating the index in 4 weeks, shrunk toward 50% on thin evidence and bounded to 25–75%                                                                | `lib/research/forecast.ts`                                  |
| Show both sides                                            | Bull, bear and quant analysts argue from the same evidence; the judge sees only verified claims                                                                                   | `lib/agents/`, `components/desk/debate-view.tsx`            |
| Turn research into a safe action                           | A ₹10,00,000 paper portfolio with position, sector, cash and drawdown limits, plus stress tests                                                                                   | `lib/portfolio/risk.ts`                                     |
| Be understandable to first-time investors                  | Plain-language and Hindi summaries, a glossary, and data-age labels                                                                                                               | `components/desk/plain-explanation.tsx`                     |
| Be accessible, fast and secure                             | See the Accessibility, Efficiency and Application security sections                                                                                                               | whole app                                                   |

## Assumptions

- **Universe:** a 23-company subset of the NIFTY 50, listed in `lib/universe.ts`, covering all 12 sectors the risk engine models. This keeps the data liquid, well-covered and comparable. The benchmark is the full NIFTY 50 index.
- **Benchmark and horizon:** "outperform" means beating the NIFTY 50 index return over the next 4 weeks.
- **Capital:** a ₹10,00,000 paper portfolio, whole shares only, no leverage, no short selling, no transaction costs or taxes.
- **Data:** daily prices from Yahoo Finance and headlines from Google News RSS are accurate enough for educational research. Filings are pasted by the user rather than scraped.
- **Trust:** the allow-list of financial publishers in `lib/config.ts` is a reasonable proxy for credibility. Agreement between 2 independent trusted publishers is enough to treat an event as confirmed.
- **Rate sensitivity:** the per-sector response to a 50 bp RBI hike is a stated assumption for stress-testing and the Judge Console's probability adjustment, not a fitted estimate.
- **Users:** a single-tenant demo with no accounts or server-side user data; saved watchlists stay in browser local storage.

## Limitations

- Yahoo Finance and Google News are unofficial free sources. They can change or rate-limit without notice.
- The rate limiter keeps its state in memory for each server instance. A multi-instance production deployment should use a shared store such as Redis.
- The client IP used for rate limiting is only unforgeable behind a platform that sets it (such as Vercel). On a bare Node server, `x-forwarded-for` can be spoofed.
- Forecast signing is off unless `FORECAST_SIGNING_SECRET` is set. Without it the portfolio route trusts client-supplied probabilities.
- The `next build` step needs network access to Google Fonts (or a self-hosted font) at build time.
- Forecasts are probabilistic and short-term. Score them over time with the included Brier score before trusting them.
