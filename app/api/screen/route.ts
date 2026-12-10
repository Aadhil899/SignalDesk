import { runInjectionCheck } from '@/lib/agents/desk'
import { MissingGoogleApiKeyError } from '@/lib/agents/model'
import { RATE_LIMITS } from '@/lib/config'
import { searchNews } from '@/lib/data/news'
import { screenResearchItem } from '@/lib/research/screening'
import { isTrustedPublisher, type NewsItem } from '@/lib/security/manipulation'
import { createRateLimiter } from '@/lib/security/rate-limit'
import { jsonError, readJsonBody, withRateLimit } from '@/lib/server/http'
import { findCompany } from '@/lib/universe'
import { screenRequestSchema } from '@/lib/validation'

export const runtime = 'nodejs'

const MAX_BODY_BYTES = 32_000
const checkRateLimit = createRateLimiter(RATE_LIMITS.screen)

export const POST = withRateLimit(checkRateLimit, 'Too many screening requests. Please wait a few minutes.', async (request) => {
  const read = await readJsonBody(request, MAX_BODY_BYTES)
  if (!read.ok) return read.response

  const parsed = screenRequestSchema.safeParse(read.body)
  if (!parsed.success) return jsonError('Invalid screening request.', 400)
  const company = findCompany(parsed.data.symbol)
  if (!company) return jsonError('Unknown company.', 400)

  const { item } = parsed.data
  let coverage: NewsItem[] = []
  let injectionFlags: number[]
  try {
    const results = await Promise.all([
      item.type === 'news' && isTrustedPublisher(item.publisher)
        ? searchNews(item.headline, 7).catch((error: unknown) => {
            console.warn(`[screen] live corroboration unavailable: ${error instanceof Error ? error.message : 'unknown error'}`)
            return []
          })
        : Promise.resolve([]),
      runInjectionCheck([item.headline, item.body], request.signal),
    ])
    coverage = results[0]
    injectionFlags = results[1]
  } catch (error) {
    if (error instanceof MissingGoogleApiKeyError) return jsonError(error.message, 503)
    console.error('[screen] injection screening failed', error instanceof Error ? error.message : error)
    return jsonError('Prompt-injection screening is temporarily unavailable.', 503)
  }

  const result = screenResearchItem(item, company, coverage, injectionFlags.length > 0)
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
})
