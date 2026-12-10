import 'server-only'
import { google } from '@ai-sdk/google'

const MODELS = [google('gemini-3.6-flash'), google('gemini-3.8-flash')] as const

export class MissingGoogleApiKeyError extends Error {
  constructor() {
    super('Google Gemini is not configured. Set GOOGLE_GENERATIVE_AI_API_KEY in the server environment.')
    this.name = 'MissingGoogleApiKeyError'
  }
}

export async function withModelFallback<T>(
  operation: (model: (typeof MODELS)[number]) => Promise<T>,
  abortSignal?: AbortSignal,
): Promise<T> {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) throw new MissingGoogleApiKeyError()

  for (const [index, model] of MODELS.entries()) {
    try {
      return await operation(model)
    } catch (error) {
      const fallback = MODELS[index + 1]
      if (!fallback || abortSignal?.aborted) throw error

      const reason = error instanceof Error ? error.message : String(error)
      console.warn(`[ai] ${model.modelId} failed; retrying with ${fallback.modelId}: ${reason}`)
    }
  }

  throw new Error('No Google Gemini model was available.')
}
