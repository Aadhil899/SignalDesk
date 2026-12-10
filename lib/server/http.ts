import type { createRateLimiter } from '@/lib/security/rate-limit'
import { clientKey } from '@/lib/security/rate-limit'

export function jsonError(message: string, status: number, headers?: HeadersInit): Response {
  return Response.json({ error: message }, { status, headers })
}

export type BodyResult = { ok: true; body: unknown } | { ok: false; response: Response }
export type BinaryBodyResult = { ok: true; bytes: Uint8Array } | { ok: false; response: Response }

const encoder = new TextEncoder()

/**
 * Reads and parses a JSON request body with a hard size limit measured in
 * bytes. A declared Content-Length over the limit is rejected before any of the
 * body is read; undeclared or understated bodies are cut off mid-stream.
 */
export async function readJsonBody(request: Request, maxBytes: number): Promise<BodyResult> {
  const tooLarge = (): BodyResult => ({ ok: false, response: jsonError('Request is too large.', 413) })

  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) return tooLarge()

  let text = ''
  if (request.body) {
    const reader = request.body.getReader()
    const decoder = new TextDecoder()
    let received = 0
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > maxBytes) {
        await reader.cancel()
        return tooLarge()
      }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  }
  // Defensive: re-check on the decoded text in case a runtime hands us a pre-read body.
  if (encoder.encode(text).byteLength > maxBytes) return tooLarge()

  try {
    return { ok: true, body: JSON.parse(text) as unknown }
  } catch {
    return { ok: false, response: jsonError('Request body must be JSON.', 400) }
  }
}

/** Reads a binary upload as a bounded stream, rejecting oversized bodies before buffering them. */
export async function readBinaryBody(request: Request, maxBytes: number): Promise<BinaryBodyResult> {
  const tooLarge = (): BinaryBodyResult => ({ ok: false, response: jsonError('Request is too large.', 413) })
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) return tooLarge()

  const chunks: Uint8Array[] = []
  let received = 0
  if (request.body) {
    const reader = request.body.getReader()
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > maxBytes) {
        await reader.cancel()
        return tooLarge()
      }
      chunks.push(value)
    }
  }
  const bytes = new Uint8Array(received)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { ok: true, bytes }
}

type RateLimiter = ReturnType<typeof createRateLimiter>

/** Wraps a route handler so over-limit clients get a 429 with Retry-After. */
export function withRateLimit(
  check: RateLimiter,
  message: string,
  handler: (request: Request) => Promise<Response>,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const limit = check(clientKey(request.headers))
    if (!limit.allowed) return jsonError(message, 429, { 'Retry-After': String(limit.retryAfterSeconds) })
    return handler(request)
  }
}
