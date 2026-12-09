import { z } from 'zod'
import { INPUT_LIMITS, RISK_LIMITS } from '@/lib/config'
import { UNIVERSE_SYMBOLS } from '@/lib/universe'

/** Request bodies are validated with strict schemas: unknown fields are rejected. */
export const researchRequestSchema = z
  .object({
    symbol: z.enum(UNIVERSE_SYMBOLS),
    eventHeadline: z.string().trim().max(INPUT_LIMITS.eventHeadlineMaxChars).optional(),
    document: z
      .object({
        name: z.string().trim().min(1).max(INPUT_LIMITS.documentNameMaxChars),
        text: z.string().trim().min(1).max(INPUT_LIMITS.documentMaxChars),
      })
      .strict()
      .optional(),
  })
  .strict()

export const portfolioRequestSchema = z
  .object({
    candidates: z
      .array(
        z
          .object({
            symbol: z.enum(UNIVERSE_SYMBOLS),
            probabilityOutperform: z.number().min(0).max(1),
            token: z.string().max(200).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(RISK_LIMITS.maxPositions),
  })
  .strict()
  .refine((body) => new Set(body.candidates.map((c) => c.symbol)).size === body.candidates.length, {
    message: 'Each symbol may appear only once.',
  })

export type ResearchRequest = z.infer<typeof researchRequestSchema>
export type PortfolioRequest = z.infer<typeof portfolioRequestSchema>
