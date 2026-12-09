# Security policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately through GitHub's "Report a vulnerability" button on the Security tab of this repository. Do not open a public issue. Expect an acknowledgement within a few days.

## What the app defends against

- **Prompt injection.** News headlines, uploaded documents and event headlines are screened for instructions and hidden text before any model sees them. Anything suspicious is quarantined. Untrusted text is also stripped of quotes and angle brackets before it is placed in a prompt.
- **Publisher spoofing.** A publisher is trusted only on an exact (normalised) match with the allow-list in `lib/config.ts`. A name that merely starts with a trusted name is rejected.
- **Fabricated evidence.** Every analyst claim must quote its source. A deterministic checker discards claims whose quote or numbers do not appear in the cited source.
- **Abuse and cost.** Request bodies are size-limited (counted in bytes), inputs are validated with strict schemas, and each route is rate limited.
- **Browser hardening.** An enforced Content-Security-Policy, HSTS with `includeSubDomains`, `nosniff`, a frame policy and a restrictive Permissions-Policy.

## Known limitations

- The rate limiter keeps its counters in memory per server instance. Use a shared store (for example Redis) for a multi-instance production deployment.
- The client IP is taken from platform headers first (`x-vercel-forwarded-for`, `x-real-ip`) and from `x-forwarded-for` only as a fallback. Outside Vercel or another proxy you control, a client can forge `x-forwarded-for` and evade the limit.
- Forecast signing is opt-in. Set `FORECAST_SIGNING_SECRET` to make `/api/portfolio` accept only probabilities issued by `/api/research`. Without it, a caller can submit any probability, which only affects their own paper portfolio.
- Yahoo Finance and Google News are unofficial, unauthenticated sources and are treated as untrusted input.
