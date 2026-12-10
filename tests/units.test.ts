import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drainNdjson } from '@/lib/client/research-stream'
import { parseNewsRss, decodeEntities } from '@/lib/data/rss'
import { returnCorrelation } from '@/lib/analytics/indicators'
import { formatDateTime, formatInr, formatPct, formatPrice, formatSignedPct } from '@/lib/format'
import { rankDocumentPassages, splitIntoPassages } from '@/lib/research/evidence'
import { createRateLimiter, clientKey } from '@/lib/security/rate-limit'
import { buildCsp } from '@/lib/security/csp'
import { TtlCache } from '@/lib/server/cache'
import { forecastStatement } from '@/lib/research/forecast'
import { signForecast, verifyForecast } from '@/lib/server/forecast-token'
import { portfolioRequestSchema, researchRequestSchema } from '@/lib/validation'
import { jsonError, readBinaryBody, readJsonBody, withRateLimit } from '@/lib/server/http'
import { jsonRequest } from './helpers/fixtures'

describe('TtlCache', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('serves a cached value until the TTL expires, then reloads', async () => {
    const cache = new TtlCache<number>(1_000)
    const load = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2)

    expect(await cache.getOrLoad('k', load)).toBe(1)
    vi.advanceTimersByTime(999)
    expect(await cache.getOrLoad('k', load)).toBe(1)
    expect(load).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(2)
    expect(await cache.getOrLoad('k', load)).toBe(2)
    expect(load).toHaveBeenCalledTimes(2)
  })

  describe('return correlation', () => {
    it('measures aligned daily-return correlation and handles constant returns', () => {
      expect(returnCorrelation([100, 110, 100, 120], [100, 110, 100, 120])).toBeCloseTo(1)
      expect(returnCorrelation([100, 100, 100], [100, 110, 105])).toBeUndefined()
    })
  })

  it('shares one in-flight request between concurrent callers', async () => {
    const cache = new TtlCache<string>(1_000)
    let resolve!: (value: string) => void
    const load = vi.fn(() => new Promise<string>((r) => (resolve = r)))

    const [a, b] = [cache.getOrLoad('k', load), cache.getOrLoad('k', load)]
    resolve('shared')
    expect(await Promise.all([a, b])).toEqual(['shared', 'shared'])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('does not cache failures and lets the next caller retry', async () => {
    const cache = new TtlCache<string>(1_000)
    const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce('up')
    await expect(cache.getOrLoad('k', load)).rejects.toThrow('down')
    expect(await cache.getOrLoad('k', load)).toBe('up')
  })

  it('evicts the oldest entry once full', async () => {
    const cache = new TtlCache<number>(60_000, 2)
    const loads = { a: vi.fn(async () => 1), b: vi.fn(async () => 2), c: vi.fn(async () => 3) }
    await cache.getOrLoad('a', loads.a)
    await cache.getOrLoad('b', loads.b)
    await cache.getOrLoad('c', loads.c)
    await cache.getOrLoad('a', loads.a)
    expect(loads.a).toHaveBeenCalledTimes(2)
  })
})

describe('request validation', () => {
  it('accepts a minimal research request and a full one', () => {
    expect(researchRequestSchema.safeParse({ symbol: 'TCS' }).success).toBe(true)
    expect(
      researchRequestSchema.safeParse({ symbol: 'ITC', eventHeadline: ' RBI news ', document: { name: 'a.txt', text: 'text' } }).success,
    ).toBe(true)
  })

  it('trims strings and rejects empty documents, long headlines and unknown fields', () => {
    expect(researchRequestSchema.parse({ symbol: 'TCS', eventHeadline: '  hi  ' }).eventHeadline).toBe('hi')
    expect(researchRequestSchema.safeParse({ symbol: 'TCS', document: { name: 'a', text: '   ' } }).success).toBe(false)
    expect(researchRequestSchema.safeParse({ symbol: 'TCS', eventHeadline: 'x'.repeat(301) }).success).toBe(false)
    expect(researchRequestSchema.safeParse({ symbol: 'TCS', document: { name: 'a', text: 'b', extra: 1 } }).success).toBe(false)
    expect(researchRequestSchema.safeParse({ symbol: 'tcs' }).success).toBe(false)
  })

  it('limits portfolio candidates in number, uniqueness and probability range', () => {
    const ok = { symbol: 'TCS', probabilityOutperform: 0.5 }
    expect(portfolioRequestSchema.safeParse({ candidates: [ok] }).success).toBe(true)
    expect(portfolioRequestSchema.safeParse({ candidates: [ok, ok] }).success).toBe(false)
    expect(portfolioRequestSchema.safeParse({ candidates: [{ ...ok, probabilityOutperform: -0.1 }] }).success).toBe(false)
    expect(portfolioRequestSchema.safeParse({ candidates: [{ ...ok, extra: 1 }] }).success).toBe(false)
    expect(portfolioRequestSchema.safeParse({ candidates: [] }).success).toBe(false)
  })
})

describe('drainNdjson', () => {
  const stage = JSON.stringify({ type: 'stage', stage: 'gather' })

  it('returns complete events and keeps the unfinished tail', () => {
    const { events, rest } = drainNdjson(`${stage}\n${stage}\n{"type":"sta`)
    expect(events).toHaveLength(2)
    expect(rest).toBe('{"type":"sta')
  })

  it('ignores blank lines', () => {
    expect(drainNdjson(`\n${stage}\n\n`).events).toHaveLength(1)
  })

  it('throws on malformed JSON', () => {
    expect(() => drainNdjson('not json\n')).toThrow(/malformed/)
  })

  it('throws on well-formed JSON that is not a known event', () => {
    expect(() => drainNdjson('{"type":"stage","stage":"launch"}\n')).toThrow(/unexpected/)
    expect(() => drainNdjson('{"type":"result","report":{}}\n')).toThrow(/unexpected/)
    expect(() => drainNdjson('[1,2]\n')).toThrow(/unexpected/)
  })

  it('accepts an error event', () => {
    expect(drainNdjson('{"type":"error","message":"nope"}\n').events).toEqual([{ type: 'error', message: 'nope' }])
  })
})

describe('parseNewsRss', () => {
  const feed = (items: string) => `<?xml version="1.0"?><rss><channel>${items}</channel></rss>`
  const item = (title: string, extra = '') => `<item><title>${title}</title>${extra}</item>`

  it('extracts title, publisher, link and ISO date, and strips the publisher suffix', () => {
    const xml = feed(
      item(
        'Infosys wins deal &amp; expands - Mint',
        '<link>https://news.example.com/a</link><pubDate>Tue, 08 Dec 2026 09:00:00 GMT</pubDate><source url="https://livemint.com">Mint</source>',
      ),
    )
    expect(parseNewsRss(xml, 10)).toEqual([
      {
        title: 'Infosys wins deal & expands',
        publisher: 'Mint',
        url: 'https://news.example.com/a',
        publisherUrl: 'https://livemint.com/',
        publishedAt: '2026-12-08T09:00:00.000Z',
      },
    ])
  })

  it('falls back to the title suffix for the publisher and drops bad links and dates', () => {
    const [parsed] = parseNewsRss(feed(item('TCS results - Reuters', '<link>javascript:alert(1)</link><pubDate>garbage</pubDate>')), 10)
    expect(parsed).toEqual({ title: 'TCS results', publisher: 'Reuters', url: undefined, publishedAt: undefined })
  })

  it('handles CDATA, honours the item limit and skips items without a title', () => {
    const xml = feed(`${item('<![CDATA[First - A]]>')}<item></item>${item('Second - B')}${item('Third - C')}`)
    const parsed = parseNewsRss(xml, 2)
    expect(parsed.map((p) => p.title)).toEqual(['First', 'Second'])
  })

  it('returns nothing for a feed with no items and decodes numeric entities', () => {
    expect(parseNewsRss('<rss></rss>', 5)).toEqual([])
    expect(decodeEntities('&#8377;5 &lt;b&gt; &quot;x&quot;')).toBe('₹5 <b> "x"')
  })
})

describe('splitIntoPassages', () => {
  it('packs paragraphs into passages no longer than the limit', () => {
    const text = Array.from({ length: 6 }, (_, i) => `Paragraph ${i} ${'x'.repeat(40)}.`).join('\n\n')
    const passages = splitIntoPassages(text, 100, 10)
    expect(passages.length).toBeGreaterThan(1)
    for (const p of passages) expect(p.length).toBeLessThanOrEqual(100)
  })

  describe('rankDocumentPassages', () => {
    it('selects passages by company and financial relevance, then restores source order', () => {
      const ranked = rankDocumentPassages(
        [
          'TCS office addresses and company contact information.',
          'TCS revenue increased and EBITDA margin improved this quarter.',
          'The board meeting took place on Wednesday.',
          'TCS debt and liquidity position remained stable.',
        ],
        2,
        ['TCS'],
      )
      expect(ranked.map(({ index }) => index)).toEqual([1, 3])
    })
  })

  it('stops at the passage cap', () => {
    const text = Array.from({ length: 20 }, (_, i) => `Paragraph ${i} ${'y'.repeat(60)}.`).join('\n\n')
    expect(splitIntoPassages(text, 80, 3)).toHaveLength(3)
  })

  it('splits long text on sentence boundaries and handles empty input', () => {
    expect(splitIntoPassages('First sentence. Second sentence. Third one.', 20, 5).length).toBeGreaterThan(1)
    expect(splitIntoPassages('   \n\n  ', 100, 5)).toEqual([])
  })

  it('truncates a single paragraph longer than the limit', () => {
    expect(splitIntoPassages('z'.repeat(500), 100, 5)[0]).toHaveLength(100)
  })
})

describe('rate limiter and client key', () => {
  it('tracks clients independently and prunes expired entries', () => {
    const check = createRateLimiter({ limit: 1, windowMs: 100 })
    expect(check('a', 0).allowed).toBe(true)
    expect(check('a', 1)).toEqual({ allowed: false, retryAfterSeconds: 1 })
    expect(check('b', 1).allowed).toBe(true)
  })

  it('prefers platform headers over a spoofable x-forwarded-for', () => {
    expect(clientKey(new Headers({ 'x-vercel-forwarded-for': '1.1.1.1', 'x-forwarded-for': '6.6.6.6' }))).toBe('1.1.1.1')
    expect(clientKey(new Headers({ 'x-real-ip': '2.2.2.2', 'x-forwarded-for': '6.6.6.6' }))).toBe('2.2.2.2')
    expect(clientKey(new Headers({ 'x-forwarded-for': '3.3.3.3, 4.4.4.4' }))).toBe('3.3.3.3')
    expect(clientKey(new Headers())).toBe('anonymous')
  })
})

describe('http helpers', () => {
  it('jsonError sets the status and body', async () => {
    const response = jsonError('Nope', 418, { 'X-Test': '1' })
    expect(response.status).toBe(418)
    expect(response.headers.get('x-test')).toBe('1')
    expect(await response.json()).toEqual({ error: 'Nope' })
  })

  it('readJsonBody parses valid JSON, including multi-byte text', async () => {
    const result = await readJsonBody(jsonRequest('http://x/', { text: '₹ नमस्ते' }), 1_000)
    expect(result).toEqual({ ok: true, body: { text: '₹ नमस्ते' } })
  })

  it('readJsonBody rejects invalid JSON with 400 and oversized bodies with 413', async () => {
    const invalid = await readJsonBody(jsonRequest('http://x/', '{bad'), 1_000)
    expect(!invalid.ok && invalid.response.status).toBe(400)
    const large = await readJsonBody(jsonRequest('http://x/', { a: 'x'.repeat(100) }), 50)
    expect(!large.ok && large.response.status).toBe(413)
    const declared = await readJsonBody(jsonRequest('http://x/', {}, { 'content-length': '5000' }), 50)
    expect(!declared.ok && declared.response.status).toBe(413)
  })

  it('readBinaryBody returns bytes and rejects oversized declared or streamed uploads', async () => {
    const valid = await readBinaryBody(new Request('http://x/', { method: 'POST', body: new Uint8Array([37, 80, 68, 70, 45]) }), 10)
    expect(valid).toEqual({ ok: true, bytes: new Uint8Array([37, 80, 68, 70, 45]) })
    const streamed = await readBinaryBody(new Request('http://x/', { method: 'POST', body: new Uint8Array(20) }), 10)
    expect(!streamed.ok && streamed.response.status).toBe(413)
    const declared = await readBinaryBody(
      new Request('http://x/', { method: 'POST', headers: { 'content-length': '100' }, body: new Uint8Array(1) }),
      10,
    )
    expect(!declared.ok && declared.response.status).toBe(413)
  })

  it('withRateLimit short-circuits with 429 and passes allowed requests through', async () => {
    const check = createRateLimiter({ limit: 1, windowMs: 60_000 })
    const handler = vi.fn(async () => new Response('ok'))
    const wrapped = withRateLimit(check, 'Slow down', handler)
    const request = () => new Request('http://x/', { headers: { 'x-real-ip': '9.9.9.9' } })
    expect((await wrapped(request())).status).toBe(200)
    const limited = await wrapped(request())
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBeTruthy()
    expect(handler).toHaveBeenCalledTimes(1)
  })
})

const SECRET = 'unit-test-secret'
const NOW = 1_800_000_000_000

describe('forecast tokens', () => {
  it('verifies a token it issued', () => {
    const token = signForecast('TCS', 0.62, NOW, SECRET)
    expect(verifyForecast('TCS', 0.62, token, NOW + 1000, SECRET)).toBe(true)
  })

  it('rejects a changed symbol, probability or secret', () => {
    const token = signForecast('TCS', 0.62, NOW, SECRET)
    expect(verifyForecast('INFY', 0.62, token, NOW, SECRET)).toBe(false)
    expect(verifyForecast('TCS', 0.75, token, NOW, SECRET)).toBe(false)
    expect(verifyForecast('TCS', 0.62, token, NOW, 'another-secret')).toBe(false)
  })

  it('rejects missing, malformed, expired and future-dated tokens', () => {
    const token = signForecast('TCS', 0.62, NOW, SECRET)
    expect(verifyForecast('TCS', 0.62, undefined, NOW, SECRET)).toBe(false)
    expect(verifyForecast('TCS', 0.62, 'garbage', NOW, SECRET)).toBe(false)
    expect(verifyForecast('TCS', 0.62, token, NOW + 25 * 3_600_000, SECRET)).toBe(false)
    expect(verifyForecast('TCS', 0.62, token, NOW - 10 * 60_000, SECRET)).toBe(false)
  })

  it('does nothing when no secret is configured', () => {
    expect(signForecast('TCS', 0.62, NOW, undefined)).toBeUndefined()
    expect(verifyForecast('TCS', 0.62, '1.abc', NOW, undefined)).toBe(false)
  })
})

describe('content security policy', () => {
  it('requires a nonce for scripts and blocks plugins, framing and base-tag abuse', () => {
    const csp = buildCsp('abc123')
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'")
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/)
    for (const directive of ["object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'", 'upgrade-insecure-requests']) {
      expect(csp).toContain(directive)
    }
  })

  it('allows eval only in development', () => {
    expect(buildCsp('n', { dev: true })).toContain("'unsafe-eval'")
    expect(buildCsp('n')).not.toContain("'unsafe-eval'")
  })
})

describe('formatting', () => {
  it('formats percentages with an explicit sign', () => {
    expect(formatPct(0.1234)).toBe('12.3%')
    expect(formatSignedPct(-0.022)).toBe('-2.2%')
    expect(formatSignedPct(0.022)).toBe('+2.2%')
    expect(formatSignedPct(0)).toBe('+0.0%')
  })

  it('formats rupees and dates for an Indian audience', () => {
    expect(formatInr(1_000_000)).toBe('₹10,00,000')
    expect(formatPrice(1234.5)).toBe('₹1,234.50')
    expect(formatDateTime('2026-12-09T09:30:00Z')).toMatch(/IST$/)
  })

  it('states a forecast in plain words', () => {
    expect(forecastStatement('Acme', 0.62)).toBe('62% probability that Acme beats the NIFTY 50 over the next 4 weeks.')
  })
})
