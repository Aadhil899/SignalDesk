import { INPUT_LIMITS, RATE_LIMITS } from '@/lib/config'
import { MissingGoogleApiKeyError } from '@/lib/agents/model'
import { MarketDataError } from '@/lib/data/market'
import { runResearch } from '@/lib/research/pipeline'
import { createRateLimiter } from '@/lib/security/rate-limit'
import { signForecast } from '@/lib/server/forecast-token'
import { jsonError, readJsonBody, withRateLimit } from '@/lib/server/http'
import type { ResearchStreamEvent } from '@/lib/types'
import { findCompany } from '@/lib/universe'
import { researchRequestSchema } from '@/lib/validation'

export const runtime = 'nodejs'
export const maxDuration = 120

const checkRateLimit = createRateLimiter(RATE_LIMITS.research)

export const POST = withRateLimit(checkRateLimit, 'Too many research requests. Please wait a few minutes.', async (request) => {
  const read = await readJsonBody(request, INPUT_LIMITS.researchRequestMaxBytes)
  if (!read.ok) return read.response

  const parsed = researchRequestSchema.safeParse(read.body)
  if (!parsed.success) return jsonError('Invalid request: choose a listed company and keep inputs within limits.', 400)

  const company = findCompany(parsed.data.symbol)
  if (!company) return jsonError('Unknown company.', 400)

  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ResearchStreamEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
      try {
        const report = await runResearch(
          {
            company,
            document: parsed.data.document,
            eventHeadline: parsed.data.eventHeadline || undefined,
            feedItems: parsed.data.feedItems,
          },
          (stage) => send({ type: 'stage', stage }),
          request.signal,
        )
        const forecastToken = signForecast(company.symbol, report.forecast.probabilityOutperform)
        send({ type: 'result', report: { ...report, forecastToken } })
      } catch (error) {
        console.error('[research] failed', error instanceof Error ? error.message : error)
        send({
          type: 'error',
          message:
            error instanceof MissingGoogleApiKeyError
              ? error.message
              : error instanceof MarketDataError
                ? error.message
                : 'The research desk could not finish this run. Please try again.',
        })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' },
  })
})
