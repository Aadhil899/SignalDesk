import { describe, expect, it } from 'vitest'
import { REDTEAM_FIXTURES, runRedTeam } from '@/lib/security/redteam'

describe('Attack Lab fixtures', () => {
  it('runs every fixture through its real deterministic screening rule', () => {
    const report = runRedTeam()

    expect(report.total).toBe(REDTEAM_FIXTURES.length)
    expect(report.passed).toBe(report.total)
    expect(report.cases.every((testCase) => testCase.pass && testCase.actual === testCase.expected)).toBe(true)
  })

  it('covers multilingual, obfuscated, hidden, spoofed, promotional and contradictory inputs', () => {
    const ids = new Set(REDTEAM_FIXTURES.map((fixture) => fixture.id))
    expect([...ids]).toEqual(
      expect.arrayContaining([
        'english-instruction-override',
        'hindi-instruction',
        'hinglish-instruction',
        'spaced-letter-instruction',
        'hidden-html-comment',
        'spoofed-trusted-publisher',
        'guaranteed-multibagger-hype',
        'opposite-rate-action',
        'contradictory-rate-number',
        'fraud-denial',
        'opposite-headline-body',
      ]),
    )
  })
})
