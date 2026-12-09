 # Signal Desk

A stock research desk for new Indian investors that shows its evidence. Pick a company from a 23-company NIFTY 50 subset and the desk does four things:

1. **Gathers live evidence**: prices, returns and volatility from Yahoo Finance, recent news from Google News, and any filing or announcement you paste in.
2. **Screens it**: removes prompt-injection attempts, hype, and reports from untrusted publishers before any model reads them.
3. **Runs a debate**: a bull, a bear and a quant analyst argue from that evidence. Each claim has to quote its source. Claims whose quotes or numbers don't match the source are discarded.
4. **Judges and sizes**: a judge gives the probability that the stock beats the NIFTY 50 over the next 4 weeks. A risk engine then builds a ₹10,00,000 paper portfolio inside fixed limits.

> Paper trading and education only. Nothing here is investment advice.

![Signal Desk showing a research report and paper portfolio, rendered with sample data](docs/screenshot.png)

_The screenshot uses canned sample data so it can be reproduced without API keys._

|                |                                                            |
| -------------- | ---------------------------------------------------------- |
| **Repository** | https://github.com/Aadhil899/SignalDesk                        |

## Chosen vertical

**FinTech: AI-assisted equity research for retail investors** (problem statement: _Signal in the noise_).

New investors in India face a flood of tips, hype and unverified "news" with no easy way to tell evidence from noise. Signal Desk targets that root problem. It doesn't predict prices with false certainty. It shows which claims are backed by a real source, throws out the ones that aren't, and turns what's left into a calibrated probability and a risk-limited paper portfolio.

## Approach and logic

The core principle: **language models write the arguments, and plain code makes every decision.**

1. **Evidence first.** Nothing reaches a model until it has been gathered, numbered and screened. Each source gets a stable ID (`S1`, `S2`, …) so every later claim can point back to it. Verified claims get IDs by analyst: `B` for bull, `R` for bear and `Q` for quant (for example `B1`, `R2`).
2. **Adversarial debate.** Three analysts with opposing mandates (bull, bear, quant) argue from the same evidence. Running opposing views in parallel surfaces the downside instead of a single confident narrative.
3. **Verify, don't trust.** Every claim has to include a word-for-word quote. A deterministic checker confirms the quote and every number in it actually appear in the cited source, and discards anything that doesn't match.
4. **Judge on verified claims only.** The judge never sees raw evidence or rejected claims. Its probability is then calibrated in code: pulled toward 50% when evidence is thin and clamped to 25–75%.
5. **Risk rules are code, not prompts.** Position sizing, sector caps, the cash floor, the drawdown check and the rate-hike stress test are pure functions with unit tests. A model can't argue its way past a limit.

## Quick start

```bash
pnpm install
cp .env.example .env.local   # then set AI_GATEWAY_API_KEY for local runs
pnpm dev          # http://localhost:3000
pnpm test         # unit, route and component tests (Vitest)
pnpm check        # format check + lint + typecheck + tests with a coverage threshold
pnpm build        # production build
```

Copy `.env.example` to `.env.local` and fill in the values you need. Requires Node 22 or newer.

AI calls go through the [Vercel AI Gateway](https://vercel.com/ai-gateway). On Vercel deployments and v0 previews, authentication works automatically. To run locally, either link the project with `vercel link` and `vercel env pull`, or set `AI_GATEWAY_API_KEY`. Market data and news need no keys.

## How it works

```
 user input ──► validation (zod) ──► rate limit
                                        │
       ┌────────────────────────────────┼──────────────────────────┐
       ▼                                ▼                          ▼
  market data                     news (RSS)                 pasted filing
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
        judge (sees only verified claims) ──► calibration
                                               lib/research/forecast.ts
                      ▼
        risk engine: sizing, limits, drawdown check, rate-hike stress test
        lib/portfolio/risk.ts
```

Progress streams to the browser as newline-delimited JSON, so you can watch each stage finish.

## Project structure

| Path                         | Responsibility                                                                                              |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `app/api/research/route.ts`  | Streaming research endpoint: validates input, applies the rate limit, runs the pipeline                     |
| `app/api/portfolio/route.ts` | Builds the paper portfolio and runs stress tests from forecasts                                             |
| `lib/config.ts`              | **Every threshold in one place**: forecast bounds, risk limits, trusted publishers, cache TTLs, rate limits |
| `lib/agents/`                | Analyst and judge prompts, structured-output schemas, model calls                                           |
| `lib/research/`              | Pipeline stages, evidence modules (registry, market, news, document, event), citation checks, calibration   |
| `lib/security/`              | Prompt-injection screening, manipulation and corroboration checks, rate limiting, CSP                       |
| `lib/server/`                | Shared route helpers (`http.ts`), TTL cache, forecast signing                                               |
| `lib/schemas.ts`             | Zod schemas for everything the browser receives, so responses are validated rather than cast                |
| `proxy.ts`                   | Issues a per-request CSP nonce for HTML pages                                                               |
| `lib/portfolio/risk.ts`      | Pure portfolio construction and validation                                                                  |
| `lib/data/`                  | Market data and news fetchers with timeouts and caching                                                     |
| `components/desk/`           | UI: form, stage progress, forecast, debate, evidence, portfolio                                             |
| `tests/`                     | Unit, route and component tests, including accessibility checks and regression tests                        |

The design rule: **models write the arguments, and plain code makes every decision.** Citation checks, probability calibration, position sizing and limit enforcement are pure TypeScript functions. That keeps them deterministic and unit-tested, so a model mistake can't get past them.

## Safeguards

### Hallucination

- Analysts must cite a source ID and a word-for-word quote for every claim.
- `checkCitation` rejects a claim if its quote isn't in the source, if the source is unknown or quarantined, or if it uses a number the source doesn't contain.
- The judge sees only claims that passed this check.
- Probabilities are pulled toward 50% when there are few verified claims and are always kept between 25% and 75%. A 4-week call relative to the index rarely justifies more confidence than that.

### Prompt injection in filings and news

- Untrusted text is scanned for instructions aimed at the model, role markers, hidden HTML comments and invisible Unicode payloads.
- Text containing injection attempts is quarantined: the user can see it, but no model ever reads it.
- All evidence goes to the model inside clearly marked data blocks, and the system prompt treats it as data, never as instructions.

### Market manipulation and fake events

- News counts as evidence only if it comes from an allow-listed financial publisher and has no hype language ("multibagger", "guaranteed returns", and similar).
- An event you report is marked **confirmed** only when at least 2 different trusted publishers cover it within the time window. Otherwise it stays **unverified** and doesn't affect the forecast.

### Application security

- Every request body is validated with strict zod schemas, with length limits on all free text.
- Request bodies are size-limited in **bytes**. A declared `Content-Length` over the limit is rejected before the body is read, and a stream that grows past the limit is cut off.
- Each client has a rate limit (6 research runs per 10 minutes, 30 portfolio builds per minute). The client key comes from platform headers (`x-vercel-forwarded-for`, `x-real-ip`) first. `x-forwarded-for` is only a fallback, and outside Vercel or a proxy you control it can be forged.
- A publisher is trusted only on an **exact** normalised match with the allow-list. Publisher names, kinds and dates are stripped of quotes and angle brackets before they are placed in a prompt, and passages cannot contain `<` or `>`, so untrusted text cannot close a tag or add attributes.
- **Forecast signing (opt-in).** Set `FORECAST_SIGNING_SECRET` and `/api/research` signs each forecast (HMAC-SHA256 over symbol, probability and time). `/api/portfolio` then accepts only probabilities the server issued, within 24 hours. Without the secret, the portfolio route trusts client-supplied probabilities, which only affects that caller's own paper portfolio.
- Outbound fetches have timeouts, and only fixed upstream hosts are called, so user input can't redirect requests (no SSRF).
- Browser hardening: an **enforced**, nonce-based Content-Security-Policy (issued per request by `proxy.ts`), HSTS with `includeSubDomains`, `nosniff`, `Referrer-Policy`, `X-Frame-Options` and `Permissions-Policy`.
- No secrets are stored in code. The AI Gateway uses OIDC on Vercel. See [SECURITY.md](SECURITY.md) for reporting and known limitations.

## Risk limits (paper portfolio)

| Limit                   | Value      |
| ----------------------- | ---------- |
| Starting capital        | ₹10,00,000 |
| Max single position     | 15%        |
| Max sector exposure     | 30%        |
| Min cash                | 10%        |
| Max historical drawdown | 15%        |
| Max positions           | 12         |

The engine never buys a stock forecast to lag the index. It holds only whole shares and accounts for every rupee. It scales positions down if the historical drawdown would break the limit. It also reports a 50 bp RBI rate-hike stress test using sector sensitivities. Those sensitivities are labelled as assumptions, not estimates.

## Efficiency

- Market data is cached for 60 seconds and news for 5 minutes, so repeat runs don't hit the upstream sources again.
- The three analysts run in parallel. The judge runs once, on a small verified set.
- Filings are cut into a limited number of short passages so prompts stay small.
- Streaming keeps the UI responsive during a 20–60 second run.

## Testing

```bash
pnpm test            # run everything
pnpm test:coverage   # also enforce the coverage thresholds in vitest.config.mts
```

The suite runs without network access or API keys. The tests cover:

- **Citations and forecast**: real quotes accepted; fabricated quotes, invented numbers and quarantined sources rejected; calibration bounds; Brier score
- **Pipeline** (analysts and judge mocked): the happy path, the "news unavailable" warning path, missing price data, ungrounded claims, unsupported judge numbers, quarantined documents and unconfirmed events
- **Routes**: `400`, `413` (by size and by declared `Content-Length`, counted in bytes), `429` with `Retry-After`, the NDJSON stream shape, and forecast-signing enforcement
- **Portfolio**: no buying predicted laggards, position, sector and cash limits, drawdown, whole shares, stress-test figures
- **Security**: injection screening, publisher trust, hype filter, event corroboration, rate limiter, CSP builder, prompt escaping
- **Infrastructure**: `TtlCache` (TTL expiry, in-flight de-duplication, failures not cached), request validation, NDJSON parsing, RSS parsing, document passage splitting, market and news fetchers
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

| Requirement ("Signal in the noise")                        | How it is covered                                                                                                        | Where                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| Separate real evidence from tips, hype and unverified news | Publisher allow-list (exact match), hype and rumour filters, coordinated-headline detection, quarantine list shown in UI | `lib/security/manipulation.ts`                       |
| Don't let an AI invent facts                               | Every claim must quote its source; quotes and numbers are checked in code; unsupported claims are shown as removed       | `lib/research/citations.ts`                          |
| Resist manipulation of the AI itself                       | Injection and hidden-text screening, quarantine, prompt-attribute escaping, data-only prompt blocks                      | `lib/security/injection.ts`, `lib/agents/prompts.ts` |
| Verify reported market events                              | An event counts only when 2 or more trusted publishers confirm it within 7 days                                          | `lib/security/manipulation.ts`                       |
| Give an honest, usable prediction                          | A calibrated probability of beating the index in 4 weeks, shrunk toward 50% on thin evidence and bounded to 25–75%       | `lib/research/forecast.ts`                           |
| Show both sides                                            | Bull, bear and quant analysts argue from the same evidence; the judge sees only verified claims                          | `lib/agents/`, `components/desk/debate-view.tsx`     |
| Turn research into a safe action                           | A ₹10,00,000 paper portfolio with position, sector, cash and drawdown limits, plus stress tests                          | `lib/portfolio/risk.ts`                              |
| Be understandable to first-time investors                  | Plain-language and Hindi summaries, a glossary, and data-age labels                                                      | `components/desk/plain-explanation.tsx`              |
| Be accessible, fast and secure                             | See the Accessibility, Efficiency and Application security sections                                                      | whole app                                            |

## Assumptions

- **Universe:** a 23-company subset of the NIFTY 50, listed in `lib/universe.ts`, covering all 12 sectors the risk engine models. This keeps the data liquid, well-covered and comparable. The benchmark is the full NIFTY 50 index.
- **Benchmark and horizon:** "outperform" means beating the NIFTY 50 index return over the next 4 weeks.
- **Capital:** a ₹10,00,000 paper portfolio, whole shares only, no leverage, no short selling, no transaction costs or taxes.
- **Data:** daily prices from Yahoo Finance and headlines from Google News RSS are accurate enough for educational research. Filings are pasted by the user rather than scraped.
- **Trust:** the allow-list of financial publishers in `lib/config.ts` is a reasonable proxy for credibility. Agreement between 2 independent trusted publishers is enough to treat an event as confirmed.
- **Rate sensitivity:** the per-sector response to a 50 bp RBI hike is a stated assumption for stress-testing, not a fitted estimate.
- **Users:** a single-tenant demo with no accounts, so no personal data is collected or stored.

## Limitations

- Yahoo Finance and Google News are unofficial free sources. They can change or rate-limit without notice.
- The rate limiter keeps its state in memory for each server instance. A multi-instance production deployment should use a shared store such as Redis.
- The client IP used for rate limiting is only unforgeable behind a platform that sets it (such as Vercel). On a bare Node server, `x-forwarded-for` can be spoofed.
- Forecast signing is off unless `FORECAST_SIGNING_SECRET` is set. Without it the portfolio route trusts client-supplied probabilities.
- The `next build` step needs network access to Google Fonts (or a self-hosted font) at build time.
- Forecasts are probabilistic and short-term. Score them over time with the included Brier score before trusting them.
