import 'server-only'
import { MissingGoogleApiKeyError } from '@/lib/agents/model'
import { ANALYST_BRIEFS } from '@/lib/agents/prompts'
import { runAnalyst, runCitationReview, runInjectionCheck, runJudge, runRebuttal, type AnalystOutput } from '@/lib/agents/desk'
import { DISCLAIMER, FORECAST, RATE_HIKE_SECTOR_SENSITIVITY } from '@/lib/config'
import { getDailySeries } from '@/lib/data/market'
import { searchNews, searchOfficialReleases } from '@/lib/data/news'
import { findUnsupportedNumbers, verifyClaims } from '@/lib/research/citations'
import { addDocumentSources, addEventEvidence, addMarketSource, addNewsSources, SourceRegistry } from '@/lib/research/evidence'
import { buildForecast } from '@/lib/research/forecast'
import { scoreHeadlineSentiment } from '@/lib/research/sentiment'
import { isOfficialResearchItem, screenResearchItem } from '@/lib/research/screening'
import { formatProbability } from '@/lib/format'
import { isTrustedPublisher, type NewsItem } from '@/lib/security/manipulation'
import type {
  AgentArgument,
  AgentRole,
  CitedSentence,
  DebateRebuttal,
  EventVerification,
  MarketSnapshot,
  ResearchReport,
  DocumentPassageStats,
  ResearchItem,
  ResearchStage,
  Source,
  VerifiedClaim,
} from '@/lib/types'
import type { Company } from '@/lib/universe'

export interface ResearchInput {
  company: Company
  document?: { name: string; text: string }
  eventHeadline?: string
  feedItems?: ResearchItem[]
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
  news: NewsItem[]
  eventCoverage: NewsItem[] | null
  feedCoverage: NewsItem[] | null
}

/** Prices are required (they throw); news is optional and degrades gracefully. */
function isRateHikeItem(item: ResearchItem): boolean {
  const text = `${item.headline}\n${item.body}`
  return (
    /\b(repo(?:\s+rate)?|policy rate|interest rate)\b/i.test(text) &&
    /\b(raise|raises|raised|raising|hike|hikes|hiked|hiking|increase|increases|increased|increasing)\b/i.test(text)
  )
}

function rateHikeBasisPoints(item: ResearchItem): number {
  const text = `${item.headline}\n${item.body}`
  const basisPoints = text.match(/(\d+(?:\.\d+)?)\s*(?:basis\s*points?|bps)\b/i)
  if (basisPoints) return Number(basisPoints[1])
  const percent = text.match(/(\d+(?:\.\d+)?)\s*%/)
  if (percent) return Number(percent[1]) * 100
  return 50
}

async function gather({ company, eventHeadline, feedItems = [] }: ResearchInput, warnings: string[]): Promise<GatheredData> {
  const [stock, benchmark, news, eventCoverage, feedCoverage, officialReleases] = await Promise.all([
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
    feedItems.length > 0 && feedItems[0].type === 'news' && isTrustedPublisher(feedItems[0].publisher)
      ? settle(searchNews(feedItems[0].headline, 7), 'Could not retrieve independent coverage for the submitted item.', warnings)
      : Promise.resolve<NewsItem[]>([]),
    settle(
      searchOfficialReleases(company.name, company.symbol),
      'Official-release search was unavailable; continuing with press coverage.',
      warnings,
    ),
  ])
  const baseNews = news ?? []
  const availableFeedCoverage = feedCoverage ?? []
  const itemNews = feedItems.map((item) => ({
    title: item.headline,
    publisher: item.publisher,
    publishedAt: new Date(`${item.date}T12:00:00.000Z`).toISOString(),
    body: item.body,
    officialSource: isOfficialResearchItem(item, company),
  }))
  return {
    stock,
    benchmark,
    news: [...baseNews, ...availableFeedCoverage, ...(officialReleases ?? []), ...itemNews],
    eventCoverage,
    feedCoverage,
  }
}

interface ScreenedEvidence {
  registry: SourceRegistry
  market: MarketSnapshot
  sources: Source[]
  event?: EventVerification
  documentPassages?: DocumentPassageStats
  headlineSentiment: ResearchReport['headlineSentiment']
}

function screenEvidence(
  input: ResearchInput,
  data: GatheredData,
  retrievedAt: string,
  warnings: string[],
  modelFlagged: ReadonlySet<string>,
): ScreenedEvidence {
  const { company, document, eventHeadline } = input
  const registry = new SourceRegistry()
  const market = addMarketSource(registry, { symbol: company.symbol, name: company.name, stock: data.stock, benchmark: data.benchmark })
  const news = data.news ?? []
  const modelFlaggedNews = new Set(news.flatMap((_, index) => (modelFlagged.has(`news:${index}`) ? [index] : [])))
  addNewsSources(registry, news, retrievedAt, modelFlaggedNews)
  const documentPassages = document ? { totalPassages: 0, selectedPassages: 0, usedPassages: 0 } : undefined
  if (document) {
    warnings.push(
      ...addDocumentSources(registry, document, retrievedAt, news, modelFlagged.has('document'), new Date(), {
        stats: documentPassages,
        relevanceTerms: [company.name, company.symbol],
      }),
    )
  }
  const event = eventHeadline
    ? addEventEvidence(registry, eventHeadline, data.eventCoverage ?? [], retrievedAt, modelFlagged.has('event'))
    : undefined
  const sources = registry.list()
  const headlineSentiment = scoreHeadlineSentiment(sources)
  return { registry, market, sources, event, documentPassages, headlineSentiment }
}

function verifyDebate(
  outputs: readonly { role: AgentRole; output: AnalystOutput }[],
  sources: readonly Source[],
  warnings: string[],
): AgentArgument[] {
  const sourcesById = new Map(sources.map((s) => [s.id, s]))
  return outputs.map(({ role, output }) => {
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

function resolveJudgeSentences(
  sentences: readonly { text: string; claimIds: string[] }[],
  claimsById: ReadonlyMap<string, VerifiedClaim>,
  warnings: string[],
  section: string,
): CitedSentence[] {
  return sentences.flatMap((sentence, index) => {
    const citedIds = [...new Set(sentence.claimIds)]
    const claims = citedIds.flatMap((id) => {
      const claim = claimsById.get(id)
      return claim ? [claim] : []
    })
    if (claims.length < citedIds.length)
      warnings.push(`Judge ${section} sentence ${index + 1} cited unknown claim IDs; those references were removed.`)
    if (claims.length === 0) {
      warnings.push(`Judge ${section} sentence ${index + 1} was omitted because it had no verified citation.`)
      return []
    }
    return [{ text: sentence.text, claims }]
  })
}

function reviewJudgeNumbers(
  judgeText: string,
  verifiedClaims: readonly VerifiedClaim[],
  sources: readonly Source[],
  warnings: string[],
): void {
  const evidenceText = [...verifiedClaims.map((c) => `${c.text} ${c.quote}`), ...sources.map((s) => s.passage)]
  const unsupported = findUnsupportedNumbers(judgeText, evidenceText)
  if (unsupported.length > 0)
    warnings.push(`Judge mentioned numbers not found in evidence (${unsupported.join(', ')}); treat them with caution.`)
}

async function buildRebuttal(
  speaker: 'bull' | 'bear',
  respondsTo: VerifiedClaim,
  verifiedClaims: readonly VerifiedClaim[],
  abortSignal: AbortSignal | undefined,
  warnings: string[],
): Promise<DebateRebuttal> {
  const noEvidenceResponse = `No verified ${speaker} evidence in this research run was identified that contradicts or materially qualifies this claim.`
  if (verifiedClaims.length === 0) {
    return { speaker, respondsTo, response: noEvidenceResponse, supportingClaims: [], status: 'no-counter-evidence' }
  }

  try {
    const output = await runRebuttal(speaker, respondsTo, verifiedClaims, abortSignal)
    if (output.formatWarning) warnings.push(`${speaker} rebuttal: ${output.formatWarning}`)
    if (output.invalidClaimIds.length > 0) {
      warnings.push(`${speaker} rebuttal referenced unknown verified claim IDs; those references were removed.`)
    }
    const claimsById = new Map(verifiedClaims.map((claim) => [claim.id, claim]))
    const supportingClaims = output.citedClaimIds.flatMap((id) => {
      const claim = claimsById.get(id)
      return claim ? [claim] : []
    })
    if (supportingClaims.length === 0 || output.noVerifiedCounterEvidence) {
      return { speaker, respondsTo, response: noEvidenceResponse, supportingClaims: [], status: 'no-counter-evidence' }
    }
    return { speaker, respondsTo, response: output.response, supportingClaims, status: 'supported' }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    console.warn(`[research] ${speaker} rebuttal unavailable: ${reason}`)
    warnings.push(`${speaker} rebuttal was unavailable (${reason}); no counter-evidence was verified in this round.`)
    return {
      speaker,
      respondsTo,
      response: `Rebuttal generation was unavailable. No counter-evidence was verified in this round; the opposing claim remains unresolved.`,
      supportingClaims: [],
      status: 'unavailable',
    }
  }
}

export async function runResearch(
  input: ResearchInput,
  onStage: (stage: ResearchStage) => void,
  abortSignal?: AbortSignal,
): Promise<ResearchReport> {
  const { company } = input
  const feedItems = input.feedItems ?? []
  const warnings: string[] = []
  const retrievedAt = new Date().toISOString()

  onStage('gather')
  const data = await gather(input, warnings)

  const injectionCandidates = [
    ...(data.news ?? []).map((item, index) => ({
      id: `news:${index}`,
      text: item.body ? `${item.title}\n${item.body}` : item.title,
    })),
    ...(input.document ? [{ id: 'document', text: input.document.text }] : []),
    ...(input.eventHeadline ? [{ id: 'event', text: input.eventHeadline }] : []),
  ]
  const flaggedIndices = await settle(
    runInjectionCheck(
      injectionCandidates.map((candidate) => candidate.text),
      abortSignal,
    ),
    'AI prompt-injection screening was unavailable; deterministic checks were used.',
    warnings,
  )
  const modelFlagged = new Set(
    (flaggedIndices ?? []).map((index) => injectionCandidates[index]?.id).filter((id): id is string => id !== undefined),
  )

  onStage('screen')
  const itemNewsStartIndex = (data.news?.length ?? 0) - feedItems.length
  for (const [index, item] of feedItems.entries()) {
    const result = screenResearchItem(item, company, data.feedCoverage ?? [], modelFlagged.has(`news:${itemNewsStartIndex + index}`))
    if (result.decision !== 'accepted') {
      throw new Error('No verified new evidence; the previous forecast is unchanged.')
    }
  }
  const { registry, market, sources, event, documentPassages, headlineSentiment } = screenEvidence(
    input,
    data,
    retrievedAt,
    warnings,
    modelFlagged,
  )

  onStage('debate')
  const analystResults = await Promise.allSettled(ROLES.map((role) => runAnalyst(role, company, sources, abortSignal)))
  const outputs: { role: AgentRole; output: AnalystOutput }[] = []
  analystResults.forEach((result, index) => {
    const role = ROLES[index]
    if (result.status === 'fulfilled') {
      outputs.push({ role, output: result.value })
      return
    }

    const reason = result.reason instanceof Error ? result.reason.message : String(result.reason)
    const warning = `${ANALYST_BRIEFS[role].title} failed; continuing with the remaining analysts. (${reason})`
    console.warn(`[research] ${warning}`)
    warnings.push(warning)
  })
  if (outputs.length < 2) {
    const configurationFailure = analystResults.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected' && result.reason instanceof MissingGoogleApiKeyError,
    )
    if (configurationFailure) throw configurationFailure.reason
    throw new Error(`Research requires at least two analysts; only ${outputs.length} completed.`)
  }

  onStage('verify')
  let debate = verifyDebate(outputs, sources, warnings)
  const quoteCheckedClaims = debate.flatMap((argument) => argument.verifiedClaims)
  const unsupportedClaimIds = await settle(
    runCitationReview(quoteCheckedClaims, abortSignal),
    'Citation model review was unavailable; retained claims are quote-checked only.',
    warnings,
  )
  if (unsupportedClaimIds && unsupportedClaimIds.length > 0) {
    const unsupported = new Set(unsupportedClaimIds)
    debate = debate.map((argument) => {
      const verifiedClaims = argument.verifiedClaims.filter((claim) => !unsupported.has(claim.id))
      const newlyRejected = argument.verifiedClaims
        .filter((claim) => unsupported.has(claim.id))
        .map(({ id: _id, ...claim }) => ({
          ...claim,
          reason: 'The cited quote did not support this claim in the second-stage citation review.',
        }))
      return { ...argument, verifiedClaims, rejectedClaims: [...argument.rejectedClaims, ...newlyRejected] }
    })
    warnings.push(`${unsupported.size} claim(s) were removed by the second-stage citation review.`)
  }
  const verifiedClaims = debate.flatMap((argument) => argument.verifiedClaims)
  onStage('rebuttal')
  const bullClaims = debate.find((argument) => argument.role === 'bull')?.verifiedClaims ?? []
  const bearClaims = debate.find((argument) => argument.role === 'bear')?.verifiedClaims ?? []
  const rebuttals: DebateRebuttal[] = []
  const bearTarget = bearClaims[0]
  if (bearTarget) rebuttals.push(await buildRebuttal('bull', bearTarget, bullClaims, abortSignal, warnings))
  const bullTarget = bullClaims[0]
  if (bullTarget) rebuttals.push(await buildRebuttal('bear', bullTarget, bearClaims, abortSignal, warnings))
  const rejectedCounts = Object.fromEntries(debate.map((d) => [d.role, d.rejectedClaims.length])) as Record<AgentRole, number>
  const rejectedTotal = debate.reduce((sum, d) => sum + d.rejectedClaims.length, 0)

  onStage('judge')
  const judge = await runJudge(company.name, verifiedClaims, rejectedCounts, market.baseRateOutperform, abortSignal)

  const claimsById = new Map(verifiedClaims.map((c) => [c.id, c]))
  const keyEvidence = judge.keyEvidenceIds.flatMap((id) => claimsById.get(id) ?? [])
  const thesis = resolveJudgeSentences(judge.thesis, claimsById, warnings, 'thesis')
  const reasoning = resolveJudgeSentences(judge.reasoning, claimsById, warnings, 'reasoning')
  const whatWouldChangeTheView = resolveJudgeSentences(judge.whatWouldChangeTheView, claimsById, warnings, 'view-change')
  const summary = resolveJudgeSentences(judge.plainSummary, claimsById, warnings, 'plain summary')
  const hindiSummary = resolveJudgeSentences(judge.hindiSummary, claimsById, warnings, 'Hindi summary')
  const glossary = judge.glossary.flatMap(({ term, meaning }, index) => {
    const [citedMeaning] = resolveJudgeSentences([meaning], claimsById, warnings, `glossary item ${index + 1}`)
    return citedMeaning ? [{ term, meaning: citedMeaning }] : []
  })
  const agentScores = ROLES.map((role) => {
    const score = judge.agentScores.find((entry) => entry.role === role)
    const [note] = score ? resolveJudgeSentences([score.note], claimsById, warnings, `${role} score note`) : []
    return { role, evidenceScore: Math.round(score?.evidenceScore ?? 0), note: note ?? null }
  })
  reviewJudgeNumbers(
    [
      ...thesis,
      ...reasoning,
      ...whatWouldChangeTheView,
      ...summary,
      ...hindiSummary,
      ...glossary.map((entry) => entry.meaning),
      ...agentScores.flatMap((entry) => (entry.note ? [entry.note] : [])),
    ]
      .map((sentence) => sentence.text)
      .join(' '),
    verifiedClaims,
    sources,
    warnings,
  )
  let forecast = buildForecast(company.name, {
    judgeProbability: judge.probabilityOutperform,
    priorProbability: market.baseRateOutperform,
    verifiedClaims: verifiedClaims.length,
    rejectedClaims: rejectedTotal,
  })
  const assumptions: ResearchReport['assumptions'] = []
  const rateHike = feedItems.find(isRateHikeItem)
  if (rateHike) {
    const sensitivityPercent = RATE_HIKE_SECTOR_SENSITIVITY[company.sector]
    if (sensitivityPercent !== undefined) {
      const basisPoints = rateHikeBasisPoints(rateHike)
      const rawAdjustment = (sensitivityPercent / 100) * (basisPoints / 50)
      const probability =
        Math.round(
          Math.min(FORECAST.maxProbability, Math.max(FORECAST.minProbability, forecast.probabilityOutperform + rawAdjustment)) * 1_000,
        ) / 1_000
      const appliedAdjustment = Math.round((probability - forecast.probabilityOutperform) * 1_000) / 1_000
      const signedPoints = `${appliedAdjustment >= 0 ? '+' : ''}${(appliedAdjustment * 100).toFixed(1)} percentage points`
      const label = `${basisPoints} bp rate-hike sensitivity assumption`
      const detail = `${company.sector} has an assumed ${sensitivityPercent >= 0 ? '+' : ''}${sensitivityPercent}% price sensitivity per 50 bp hike. For this simulation, the same scaled value is applied one-for-one as a probability adjustment (${signedPoints}); this is an illustrative assumption, not a measured forecast effect.`
      assumptions.push({ label, detail, probabilityAdjustment: appliedAdjustment })
      forecast = {
        ...forecast,
        probabilityOutperform: probability,
        direction:
          probability >= FORECAST.outperformThreshold
            ? 'outperform'
            : probability <= FORECAST.underperformThreshold
              ? 'underperform'
              : 'in-line',
        statement: `${formatProbability(probability)} probability that ${company.name} beats the ${FORECAST.benchmarkName} over the next ${FORECAST.horizonLabel}.`,
        calibrationNote: `${forecast.calibrationNote} ${label} applied after model calibration.`,
      }
    } else {
      warnings.push(`No rate-hike sensitivity is configured for the ${company.sector} sector; no probability adjustment was applied.`)
    }
  }

  return {
    id: crypto.randomUUID(),
    createdAt: forecast.createdAt,
    company,
    market,
    sources,
    quarantined: registry.quarantined,
    ...(documentPassages ? { documentPassages } : {}),
    headlineSentiment,
    event,
    debate,
    rebuttals,
    verdict: {
      thesis,
      reasoning,
      keyEvidence,
      whatWouldChangeTheView,
      agentScores,
    },
    forecast,
    ...(assumptions.length > 0 ? { assumptions } : {}),
    explanation: { summary, hindiSummary, glossary },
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
