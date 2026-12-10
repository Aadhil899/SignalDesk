import { RATE_LIMITS } from '@/lib/config'
import { runRedTeam } from '@/lib/security/redteam'
import { createRateLimiter } from '@/lib/security/rate-limit'
import { withRateLimit } from '@/lib/server/http'

export const runtime = 'nodejs'

const checkRateLimit = createRateLimiter(RATE_LIMITS.redteam)

export const GET = withRateLimit(checkRateLimit, 'Too many Attack Lab requests. Please wait a minute.', async () => {
  return Response.json(runRedTeam(), { headers: { 'Cache-Control': 'no-store' } })
})
