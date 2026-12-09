/**
 * Fixed-window, per-instance rate limiter. It bounds model and upstream cost
 * from a single client; it is best-effort across serverless instances.
 */
export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const hits = new Map<string, { count: number; resetAt: number }>()

  return function check(key: string, now = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
    if (hits.size > 5_000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k)
    }
    const entry = hits.get(key)
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs })
      return { allowed: true, retryAfterSeconds: 0 }
    }
    if (entry.count >= limit) {
      return { allowed: false, retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000) }
    }
    entry.count++
    return { allowed: true, retryAfterSeconds: 0 }
  }
}

/**
 * Best-effort client identifier. Platform-set headers come first because the
 * client cannot forge them on that platform (Vercel overwrites them). A plain
 * `x-forwarded-for` is only trustworthy behind a proxy you control: on a bare
 * Node server a client can send any value and dodge the limit.
 */
export function clientKey(headers: Headers): string {
  const platform = headers.get('x-vercel-forwarded-for') ?? headers.get('x-real-ip')
  if (platform) return platform.split(',')[0].trim()
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anonymous'
}
