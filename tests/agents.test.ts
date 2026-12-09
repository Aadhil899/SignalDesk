import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Source } from '@/lib/types'

const generateText = vi.hoisted(() => vi.fn())
vi.mock('ai', () => ({ generateText, Output: { object: ({ schema }: { schema: unknown }) => ({ schema }) } }))

import { analystOutputSchema, judgeOutputSchema, runAnalyst, runJudge } from '@/lib/agents/desk'
import { analystInstructions, analystPrompt, JUDGE_INSTRUCTIONS, judgePrompt } from '@/lib/agents/prompts'

const sources: Source[] = [
  {
    id: 'S1',
    kind: 'news',
    title: 't',
    publisher: 'Reuters',
    retrievedAt: '2026-12-09T00:00:00Z',
    passage: 'A passage',
    trust: 'verified-publisher',
  },
]

beforeEach(() => vi.clearAllMocks())

describe('runAnalyst', () => {
  it('limits claims and risks to a sane size', async () => {
    generateText.mockResolvedValue({
      output: {
        summary: 's',
        claims: Array.from({ length: 10 }, (_, i) => ({ text: `c${i}`, sourceId: 'S1', quote: 'q' })),
        risks: Array.from({ length: 9 }, (_, i) => `r${i}`),
      },
    })
    const result = await runAnalyst('bull', { name: 'Acme', symbol: 'ACME' }, sources)
    expect(result.claims).toHaveLength(6)
    expect(result.risks).toHaveLength(5)
    const call = generateText.mock.calls[0][0]
    expect(call.model.provider).toBe('google.generative-ai')
    expect(call.prompt).toContain('<source id="S1"')
    expect(call.instructions).toContain('Bull analyst')
  })
})

describe('runJudge', () => {
  it('limits lists in the judge output', async () => {
    generateText.mockResolvedValue({
      output: {
        probabilityOutperform: 0.6,
        thesis: 't',
        reasoning: 'r',
        keyEvidenceIds: [],
        whatWouldChangeTheView: Array.from({ length: 8 }, (_, i) => `w${i}`),
        agentScores: [],
        plainSummary: 'p',
        hindiSummary: 'h',
        glossary: Array.from({ length: 8 }, (_, i) => ({ term: `t${i}`, meaning: 'm' })),
      },
    })
    const result = await runJudge('Acme', [], { bull: 0, bear: 0, quant: 0 })
    expect(result.whatWouldChangeTheView).toHaveLength(5)
    expect(result.glossary).toHaveLength(5)
    expect(generateText.mock.calls[0][0].prompt).toContain('(none)')
  })
})

describe('schemas and prompts', () => {
  it('scores evidence on a 0-10 scale, so the UI must not rescale it', () => {
    const base = { role: 'bull', note: 'n' }
    const schema = judgeOutputSchema.shape.agentScores.element
    expect(schema.safeParse({ ...base, evidenceScore: 10 }).success).toBe(true)
    expect(schema.safeParse({ ...base, evidenceScore: 11 }).success).toBe(false)
  })

  it('requires claims to carry a source and quote', () => {
    expect(analystOutputSchema.safeParse({ summary: 's', risks: [], claims: [{ text: 't' }] }).success).toBe(false)
  })

  it('tells every analyst and the judge the same hard rules, and the judge the ID format', () => {
    expect(analystInstructions('quant')).toContain('ONLY facts found in the SOURCES')
    expect(JUDGE_INSTRUCTIONS).toContain('"B1", "R2", "Q1"')
    expect(analystPrompt('Acme', 'ACME', sources)).toContain('Company: Acme (NSE: ACME)')
    expect(judgePrompt('Acme', [], { bull: 1, bear: 2, quant: 3 })).toContain('bull=1, bear=2, quant=3')
  })
})
