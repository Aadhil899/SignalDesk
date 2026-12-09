import 'server-only'
import { generateText, Output } from 'ai'
import { z } from 'zod'
import { analystInstructions, analystPrompt, JUDGE_INSTRUCTIONS, judgePrompt } from '@/lib/agents/prompts'
import { AI_MODEL } from '@/lib/config'
import type { AgentRole, Source, VerifiedClaim } from '@/lib/types'

const claimSchema = z.object({
  text: z.string().describe('One factual claim in plain English.'),
  sourceId: z.string().describe('The id of the single source supporting the claim, e.g. "S2".'),
  quote: z.string().describe('Verbatim span copied from that source passage.'),
})

export const analystOutputSchema = z.object({
  summary: z.string(),
  claims: z.array(claimSchema),
  risks: z.array(z.string()),
})
export type AnalystOutput = z.infer<typeof analystOutputSchema>

export const judgeOutputSchema = z.object({
  probabilityOutperform: z.number().min(0).max(1),
  thesis: z.string(),
  reasoning: z.string(),
  keyEvidenceIds: z.array(z.string()),
  whatWouldChangeTheView: z.array(z.string()),
  agentScores: z.array(
    z.object({
      role: z.enum(['bull', 'bear', 'quant']),
      evidenceScore: z.number().min(0).max(10),
      note: z.string(),
    }),
  ),
  plainSummary: z.string(),
  hindiSummary: z.string(),
  glossary: z.array(z.object({ term: z.string(), meaning: z.string() })),
})
export type JudgeOutput = z.infer<typeof judgeOutputSchema>

const MAX_CLAIMS = 6
const MAX_LIST = 5

export async function runAnalyst(
  role: AgentRole,
  company: { name: string; symbol: string },
  sources: readonly Source[],
  abortSignal?: AbortSignal,
): Promise<AnalystOutput> {
  const { output } = await generateText({
    model: AI_MODEL,
    instructions: analystInstructions(role),
    prompt: analystPrompt(company.name, company.symbol, sources),
    output: Output.object({ schema: analystOutputSchema }),
    abortSignal,
  })
  return { ...output, claims: output.claims.slice(0, MAX_CLAIMS), risks: output.risks.slice(0, MAX_LIST) }
}

export async function runJudge(
  companyName: string,
  claims: readonly VerifiedClaim[],
  rejectedCounts: Record<AgentRole, number>,
  abortSignal?: AbortSignal,
): Promise<JudgeOutput> {
  const { output } = await generateText({
    model: AI_MODEL,
    instructions: JUDGE_INSTRUCTIONS,
    prompt: judgePrompt(companyName, claims, rejectedCounts),
    output: Output.object({ schema: judgeOutputSchema }),
    abortSignal,
  })
  return {
    ...output,
    whatWouldChangeTheView: output.whatWouldChangeTheView.slice(0, MAX_LIST),
    glossary: output.glossary.slice(0, MAX_LIST),
  }
}
