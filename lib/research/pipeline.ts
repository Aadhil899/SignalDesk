import 'server-only'
import { ANALYST_BRIEFS } from '@/lib/agents/prompts'
import { runAnalyst, runJudge, type AnalystOutput, type JudgeOutput } from '@/lib/agents/desk'
import { DISCLAIMER, FORECAST } from '@/lib/config'
import { getDailySeries } from '@/lib/data/market'
import { searchNews } from '@/lib/data/news'
import { findUnsupportedNumbers, verifyClaims } from '@/lib/research/citations'
import { addDocumentSources, addEventEvidence, addMarketSource, addNewsSources, SourceRegistry } from '@/lib/research/evidence'
import { buildForecast } from '@/lib/research/forecast'
import type { NewsItem } from '@/lib/security/manipulation'
import type {
  AgentArgument,
  AgentRole,
  EventVerification,
  MarketSnapshot,
  ResearchReport,
  ResearchStage,
  Source,
  VerifiedClaim,
} from '@/lib/types'
import type { Company } from '@/lib/universe'

export interface ResearchInput {
  company: Company
  document?: { name: string; text: string }
  eventHeadline?: string
}

export const ROLES: AgentRole[] = ['bull', 'bear', 'quant']

/**
 * Resolves an optional upstream call. A failure never aborts the run, but it is
 * never silent either: the reason is logged and a user-visible warning is added.
 */
export async function settle<T>(promise: Promise<T>, failureWarning: string, warnings: string[]): Promise<T | null> {
  try {
    return await promise
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown error'
    console.warn(`[research] optional step failed: ${reason}`)
    warnings.push(`${failureWarning} (${reason})`)
    return null
  }
}

interface GatheredData {
  stock: Awaited<ReturnType<typeof getDailySeries>>
  benchmark: Awaited<ReturnType<typeof getDailySeries>>
  news: NewsItem[] | null
  eventCoverage: NewsItem[] | null
}

/** Prices are required (they throw); news is optional and degrades gracefully. */
async function gather({ company, eventHeadline }: ResearchInput, warnings: string[]): Promise<GatheredData> {
  const [stock, benchmark, news, eventCoverage] = await Promise.all([
    getDailySeries(company.symbol),
    getDailySeries(FORECAST.benchmarkSymbol),
    settle(
      searchNews(`"${company.name}" stock`),
      'News feed was unavailable; analysis uses market data and any uploaded document only.',
      warnings,
    ),
    eventHeadline
      ? settle(searchNews(eventHeadline, 7), 'Could not check the reported event against news coverage.', warnings)
      : Promise.resolve<NewsItem[]>([]),
  ])
  return { stock, benchmark, news, eventCoverage }
}

interface ScreenedEvidence {
  registry: SourceRegistry
  market: MarketSnapshot
  sources: Source[]
  event?: EventVerification
}

function screenEvidence(input: ResearchInput, data: GatheredData, retrievedAt: string, warnings: string[]): ScreenedEvidence {
  const { company, document, eventHeadline } = input
  const registry = new SourceRegistry()
  const market = addMarketSource(registry, { symbol: company.symbol, name: company.name, stock: data.stock, benchmark: data.benchmark })
  addNewsSources(registry, data.news ?? [], retrievedAt)
  if (document) warnings.push(...addDocumentSources(registry, document, retrievedAt))
  const event = eventHeadline ? addEventEvidence(registry, eventHeadline, data.eventCoverage ?? [], retrievedAt) : undefined
  return { registry, market, sources: registry.list(), event }
}

function verifyDebate(outputs: readonly AnalystOutput[], sources: readonly Source[], warnings: string[]): AgentArgument[] {
  const sourcesById = new Map(sources.map((s) => [s.id, s]))
  return outputs.map((output, i) => {
    const role = ROLES[i]
    const { verified, rejected } = verifyClaims(role, output.claims, sourcesById)
    if (verified.length === 0) warnings.push(`${ANALYST_BRIEFS[role].title} produced no verifiable claims.`)
    return {
      role,
      title: ANALYST_BRIEFS[role].title,
      stance: ANALYST_BRIEFS[role].stance,
      summary: output.summary,
      risks: output.risks,
      verifiedClaims: verified,
      rejectedClaims: rejected,
    }
  })
}

function reviewJudgeNumbers(
  judge: JudgeOutput,
  verifiedClaims: readonly VerifiedClaim[],
  sources: readonly Source[],
  warnings: string[],
): void {
  const evidenceText = [...verifiedClaims.map((c) => `${c.text} ${c.quote}`), ...sources.map((s) => s.passage)]
  const unsupported = findUnsupportedNumbers(`${judge.thesis} ${judge.reasoning}`, evidenceText)
  if (unsupported.length > 0)
    warnings.push(`Judge mentioned numbers not found in evidence (${unsupported.join(', ')}); treat them with caution.`)
}

export async function runResearch(
  input: ResearchInput,
  onStage: (stage: ResearchStage) => void,
  abortSignal?: AbortSignal,
): Promise<ResearchReport> {
  const { company } = input
  const warnings: string[] = []
  const retrievedAt = new Date().toISOString()

  onStage('gather')
  const data = await gather(input, warnings)

  onStage('screen')
  const { registry, market, sources, event } = screenEvidence(input, data, retrievedAt, warnings)

  onStage('debate')
  const outputs = await Promise.all(ROLES.map((role) => runAnalyst(role, company, sources, abortSignal)))

  onStage('verify')
  const debate = verifyDebate(outputs, sources, warnings)
  const verifiedClaims = debate.flatMap((d) => d.verifiedClaims)
  const rejectedCounts = Object.fromEntries(debate.map((d) => [d.role, d.rejectedClaims.length])) as Record<AgentRole, number>
  const rejectedTotal = debate.reduce((sum, d) => sum + d.rejectedClaims.length, 0)

  onStage('judge')
  const judge = await runJudge(company.name, verifiedClaims, rejectedCounts, abortSignal)
  reviewJudgeNumbers(judge, verifiedClaims, sources, warnings)

  const claimsById = new Map(verifiedClaims.map((c) => [c.id, c]))
  const keyEvidence = judge.keyEvidenceIds.flatMap((id) => claimsById.get(id) ?? [])
  const forecast = buildForecast(company.name, {
    judgeProbability: judge.probabilityOutperform,
    verifiedClaims: verifiedClaims.length,
    rejectedClaims: rejectedTotal,
  })

  return {
    id: crypto.randomUUID(),
    createdAt: forecast.createdAt,
    company,
    market,
    sources,
    quarantined: registry.quarantined,
    event,
    debate,
    verdict: {
      thesis: judge.thesis,
      reasoning: judge.reasoning,
      keyEvidence,
      whatWouldChangeTheView: judge.whatWouldChangeTheView,
      agentScores: ROLES.map((role) => {
        const score = judge.agentScores.find((s) => s.role === role)
        return { role, evidenceScore: Math.round(score?.evidenceScore ?? 0), note: score?.note ?? 'Not scored.' }
      }),
    },
    forecast,
    explanation: { summary: judge.plainSummary, hindiSummary: judge.hindiSummary, glossary: judge.glossary },
    integrity: {
      verifiedClaims: verifiedClaims.length,
      rejectedClaims: rejectedTotal,
      quarantinedItems: registry.quarantined.length,
      injectionAttemptsBlocked: registry.injectionAttempts,
      warnings,
    },
    disclaimer: DISCLAIMER,
  }
}
