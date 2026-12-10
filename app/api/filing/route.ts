import { INPUT_LIMITS, RATE_LIMITS } from '@/lib/config'
import { extractPdfText } from '@/lib/data/pdf'
import { createRateLimiter } from '@/lib/security/rate-limit'
import { jsonError, readBinaryBody, withRateLimit } from '@/lib/server/http'

export const runtime = 'nodejs'
export const maxDuration = 30

const checkRateLimit = createRateLimiter(RATE_LIMITS.document)

export const POST = withRateLimit(checkRateLimit, 'Too many document uploads. Please wait a few minutes.', async (request) => {
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/pdf') {
    return jsonError('Upload a PDF file.', 415)
  }

  const read = await readBinaryBody(request, INPUT_LIMITS.documentPdfMaxBytes)
  if (!read.ok) return read.response
  if (read.bytes.byteLength === 0) return jsonError('The uploaded PDF is empty.', 400)

  try {
    const extracted = await extractPdfText(read.bytes)
    const name = request.headers.get('x-document-name')?.trim().slice(0, INPUT_LIMITS.documentNameMaxChars) || 'Uploaded filing.pdf'
    return Response.json({ name, ...extracted }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[filing] PDF extraction failed', error instanceof Error ? error.message : error)
    return jsonError(error instanceof Error ? error.message : 'Could not extract text from this PDF.', 422)
  }
})
