import { errorBodySchema, researchStreamEventSchema } from '@/lib/schemas'
import type { ResearchStreamEvent } from '@/lib/types'

/**
 * Splits a growing NDJSON buffer into complete events plus the unfinished tail.
 * Every line is validated; a malformed or unexpected line throws rather than
 * being passed to the UI as if it were well-formed.
 * Pure so it can be tested without a network.
 */
export function drainNdjson(buffer: string): { events: ResearchStreamEvent[]; rest: string } {
  const lines = buffer.split('\n')
  const rest = lines.pop() ?? ''
  const events = lines
    .filter((line) => line.trim())
    .map((line) => {
      let json: unknown
      try {
        json = JSON.parse(line)
      } catch {
        throw new Error('The research desk sent a malformed response.')
      }
      const parsed = researchStreamEventSchema.safeParse(json)
      if (!parsed.success) throw new Error('The research desk sent an unexpected response.')
      return parsed.data
    })
  return { events, rest }
}

export async function streamResearch(body: unknown, onEvent: (event: ResearchStreamEvent) => void, signal?: AbortSignal): Promise<void> {
  const response = await fetch('/api/research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok || !response.body) {
    const data = errorBodySchema.safeParse(await response.json().catch(() => null))
    throw new Error((data.success && data.data.error) || `Request failed (${response.status}).`)
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const drained = drainNdjson(buffer + value)
    buffer = drained.rest
    drained.events.forEach(onEvent)
  }
  if (buffer.trim()) drainNdjson(`${buffer}\n`).events.forEach(onEvent)
}
