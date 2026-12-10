import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Source, VerifiedClaim } from '@/lib/types'

const generateText = vi.hoisted(() => vi.fn())
vi.mock('ai', () => ({ generateText, Output: { object: ({ schema }: { schema: unknown }) => ({ schema }) } }))

import {
  analystOutputSchema,
  judgeOutputSchema,
  runAnalyst,
  runCitationReview,
  runInjectionCheck,
  runJudge,
  runRebuttal,
} from '@/lib/agents/desk'
import { analystInstructions, analystPrompt, JUDGE_INSTRUCTIONS, judgePrompt, REBUTTAL_INSTRUCTIONS } from '@/lib/agents/prompts'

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

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'test-key')
})

afterEach(() => vi.unstubAllEnvs())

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
    expect(call.model.modelId).toBe('gemini-3.6-flash')
    expect(call.prompt).toContain('<source id="S1"')
    expect(call.instructions).toContain('Bull analyst')
  })

  it('uses the fallback model when the primary request fails', async () => {
    generateText.mockRejectedValueOnce(new Error('primary unavailable')).mockResolvedValueOnce({
      output: { summary: 's', claims: [], risks: [] },
    })
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    await runAnalyst('bull', { name: 'Acme', symbol: 'ACME' }, sources)

    expect(generateText.mock.calls.map(([call]) => call.model.modelId)).toEqual(['gemini-3.6-flash', 'gemini-3.8-flash'])
  })

  it('explains how to configure a missing Google API key', async () => {
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', '')

    await expect(runAnalyst('bull', { name: 'Acme', symbol: 'ACME' }, sources)).rejects.toThrow('GOOGLE_GENERATIVE_AI_API_KEY')
    expect(generateText).not.toHaveBeenCalled()
  })

  it('returns only model-flagged candidate indices for quarantine', async () => {
    generateText.mockResolvedValue({ output: { flaggedIndices: [1, 1, 9] } })

    await expect(runInjectionCheck(['ordinary filing text', 'text addressing an AI'])).resolves.toEqual([1])
    expect(generateText.mock.calls[0][0].instructions).toContain('never decide that text is safe or credible')
  })

  it('returns only known IDs rejected by the second-stage citation review', async () => {
    const claim: VerifiedClaim = { id: 'B1', agent: 'bull', text: 'Profit grew.', quote: 'profit grew by 14%', sourceId: 'S1' }
    generateText.mockResolvedValue({ output: { unsupportedClaimIds: ['B1', 'unknown', 'B1'] } })

    await expect(runCitationReview([claim])).resolves.toEqual(['B1'])
    expect(generateText.mock.calls[0][0].instructions).toContain('must never add, rewrite, or approve evidence')
  })

  it('limits rebuttal citations to accepted verified claims and exposes invalid IDs', async () => {
    const target: VerifiedClaim = {
      id: 'R1',
      agent: 'bear',
      text: 'Returns were negative.',
      quote: '1-month return: -3.1%',
      sourceId: 'S1',
    }
    const accepted: VerifiedClaim = {
      id: 'B1',
      agent: 'bull',
      text: 'Returns were positive.',
      quote: '1-month return: +3.1%',
      sourceId: 'S1',
    }
    generateText.mockResolvedValue({
      output: {
        response: 'The verified return evidence points the other way.',
        citedClaimIds: ['B1', 'unknown', 'B1'],
        noVerifiedCounterEvidence: false,
      },
    })

    const result = await runRebuttal('bull', target, [accepted])

    expect(result.citedClaimIds).toEqual(['B1'])
    expect(result.invalidClaimIds).toEqual(['unknown'])
    expect(result.noVerifiedCounterEvidence).toBe(false)
    expect(generateText.mock.calls[0][0].instructions).toContain('only the supplied already-verified claims')
    expect(generateText.mock.calls[0][0].prompt).toContain('"id":"R1"')
  })
})

describe('runJudge', () => {
  it('limits lists in the judge output', async () => {
    generateText.mockResolvedValue({
      output: {
        probabilityOutperform: 0.6,
        thesis: [{ text: 't', claimIds: [] }],
        reasoning: [{ text: 'r', claimIds: [] }],
        keyEvidenceIds: [],
        whatWouldChangeTheView: Array.from({ length: 8 }, (_, i) => ({ text: `w${i}`, claimIds: [] })),
        agentScores: [],
        plainSummary: [{ text: 'p', claimIds: [] }],
        hindiSummary: [{ text: 'h', claimIds: [] }],
        glossary: Array.from({ length: 8 }, (_, i) => ({ term: `t${i}`, meaning: { text: 'm', claimIds: [] } })),
      },
    })
    const result = await runJudge('Acme', [], { bull: 0, bear: 0, quant: 0 }, 0.57)
    expect(result.whatWouldChangeTheView).toHaveLength(5)
    expect(result.glossary).toHaveLength(5)
    expect(generateText.mock.calls[0][0].prompt).toContain('HISTORICAL PRIOR: 57.0%')
    expect(generateText.mock.calls[0][0].prompt).toContain('(none)')
  })
})

describe('schemas and prompts', () => {
  it('scores evidence on a 0-10 scale, so the UI must not rescale it', () => {
    const base = { role: 'bull', note: { text: 'n', claimIds: [] } }
    const schema = judgeOutputSchema.shape.agentScores.element
    expect(schema.safeParse({ ...base, evidenceScore: 10 }).success).toBe(true)
    expect(schema.safeParse({ ...base, evidenceScore: 11 }).success).toBe(false)
  })

  it('requires claims to carry a source and quote', () => {
    expect(analystOutputSchema.safeParse({ summary: 's', risks: [], claims: [{ text: 't' }] }).success).toBe(false)
  })

  it('tells every analyst and the judge the same hard rules, and the judge the ID format', () => {
    expect(analystInstructions('quant')).toContain('ONLY facts found in the SOURCES')
    expect(analystInstructions('bear')).toContain('ordered strongest first')
    expect(JUDGE_INSTRUCTIONS).toContain('"B1", "R2", "Q1"')
    expect(REBUTTAL_INSTRUCTIONS).toContain('Do not invent facts')
    expect(analystPrompt('Acme', 'ACME', sources)).toContain('Company: Acme (NSE: ACME)')
    expect(judgePrompt('Acme', [], { bull: 1, bear: 2, quant: 3 }, 0.56)).toContain('HISTORICAL PRIOR: 56.0%')
    expect(judgePrompt('Acme', [], { bull: 1, bear: 2, quant: 3 }, 0.56)).toContain('bull=1, bear=2, quant=3')
  })
})
