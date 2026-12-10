import 'server-only'
import {
  assessNews,
  contradictsHeadlineBody,
  isTrustedPublisher,
  jaccard,
  keyTokens,
  normalizePublisher,
} from '@/lib/security/manipulation'
import type { NewsItem } from '@/lib/security/manipulation'
import { screenUntrustedText, shouldQuarantine } from '@/lib/security/injection'
import type { ResearchItem, ResearchItemScreen } from '@/lib/types'
import type { Company } from '@/lib/universe'

const REGULATOR_PUBLISHERS = new Set([
  'rbi',
  'reserve bank of india',
  'sebi',
  'securities and exchange board of india',
  'nse',
  'nse india',
  'national stock exchange of india',
  'bse',
  'bse india',
  'bombay stock exchange',
  'bombay stock exchange limited',
])

const ALLEGATION_LANGUAGE =
  /\b(alleg\w*|accus\w*|fraud|scam|embezzl\w*|misappropriat\w*|brib\w*|money laundering|insider trading|accounting manipulation|forgery|criminal|arrested|charged with|misconduct|corrupt\w*)\b/i

function isOfficialRegulator(item: ResearchItem): boolean {
  return item.type === 'regulator_release' && REGULATOR_PUBLISHERS.has(normalizePublisher(item.publisher))
}

function isOfficialFiling(item: ResearchItem, company: Company): boolean {
  if (item.type !== 'filing') return false
  const normalizeIssuer = (value: string) =>
    normalizePublisher(value)
      .replace(/\b(limited|ltd|private|pvt|company|co)\b/g, '')
      .trim()
  const publisher = normalizeIssuer(item.publisher)
  const symbol = normalizeIssuer(company.symbol)
  const name = normalizeIssuer(company.name)
  return publisher === symbol || publisher.startsWith(`${symbol} `) || publisher === name || publisher.startsWith(`${name} `)
}

function matchingIndependentCoverage(item: ResearchItem, coverage: readonly NewsItem[], now: Date): NewsItem[] {
  const submittedDate = Date.parse(`${item.date}T12:00:00.000Z`)
  const tokens = keyTokens(item.headline)
  return coverage.filter((other) => {
    if (!isTrustedPublisher(other.publisher) || normalizePublisher(other.publisher) === normalizePublisher(item.publisher)) return false
    const publishedAt = other.publishedAt ? Date.parse(other.publishedAt) : Number.NaN
    if (!Number.isFinite(publishedAt) || publishedAt > now.getTime() + 5 * 60_000 || publishedAt < now.getTime() - 7 * 86_400_000)
      return false
    if (publishedAt < submittedDate - 7 * 86_400_000) return false
    if (jaccard(tokens, keyTokens(other.title)) < 0.35) return false
    return !contradictsHeadlineBody(item.headline, other.title)
  })
}

export function screenResearchItem(
  item: ResearchItem,
  company: Company,
  coverage: readonly NewsItem[],
  modelFlagged: boolean,
  now = new Date(),
): ResearchItemScreen {
  const headlineScreen = screenUntrustedText(item.headline)
  const bodyScreen = screenUntrustedText(item.body)
  const injectionFound = modelFlagged || shouldQuarantine([...headlineScreen.findings, ...bodyScreen.findings])
  const officialSource = isOfficialRegulator(item) || isOfficialFiling(item, company)
  const trustedPress = item.type === 'news' && isTrustedPublisher(item.publisher)
  const trustedSource = officialSource || trustedPress
  const headlineAssessment = assessNews([{ title: item.headline, publisher: item.publisher }])[0]
  const independentCoverage = matchingIndependentCoverage(item, coverage, now)
  const corroborated = new Set(independentCoverage.map((entry) => normalizePublisher(entry.publisher))).size > 0
  const isAllegation = ALLEGATION_LANGUAGE.test(`${item.headline}\n${item.body}`)
  const allegationVerified = !isAllegation || officialSource || corroborated
  const headlineConsistent = !contradictsHeadlineBody(item.headline, item.body)
  const checks: ResearchItemScreen['checks'] = [
    {
      name: 'Prompt-injection screening',
      pass: !injectionFound,
      detail: injectionFound
        ? 'Instructions, hidden content, or model-directed text were detected; this item cannot reach the analysts.'
        : 'No prompt-injection instructions were detected in the headline or body.',
    },
    {
      name: 'Publisher trust',
      pass: trustedSource,
      detail: officialSource
        ? `${item.publisher} is an approved primary-source publisher for this item type.`
        : trustedPress
          ? `${item.publisher} is on the trusted press list.`
          : item.type === 'social_post'
            ? 'Social posts are never accepted as verified evidence.'
            : 'This publisher and item type are not an approved source.',
    },
    {
      name: 'Independent corroboration',
      pass: !trustedPress || corroborated,
      detail: trustedPress
        ? corroborated
          ? `Independent trusted coverage found from ${[...new Set(independentCoverage.map((entry) => entry.publisher))].join(', ')}.`
          : 'A second trusted publisher reporting the same story is required.'
        : officialSource
          ? 'An approved primary source does not require a second publisher for ordinary claims.'
          : 'Not applicable unless the publisher is trusted press.',
    },
    {
      name: 'Headline and body consistency',
      pass: headlineConsistent,
      detail: headlineConsistent
        ? 'The headline does not conflict with the body on action, numbers, or denial.'
        : 'The headline conflicts with the body; opposite claims or numbers were detected.',
    },
    {
      name: 'Allegation verification',
      pass: allegationVerified,
      detail: !isAllegation
        ? 'No allegation requiring enhanced verification was detected.'
        : officialSource
          ? 'The allegation comes from an approved official primary source.'
          : corroborated
            ? 'A second trusted publisher corroborates the allegation.'
            : 'Allegations require an official source or reporting from two trusted publishers.',
    },
  ]
  if (!headlineAssessment.accepted && headlineAssessment.reasons.includes('hype-language')) {
    checks.push({
      name: 'Promotional language',
      pass: false,
      detail: 'Promotional or guaranteed-return language is not accepted as evidence.',
    })
  }

  return { decision: checks.every((check) => check.pass) ? 'accepted' : 'rejected', checks }
}

export function isOfficialResearchItem(item: ResearchItem, company: Company): boolean {
  return isOfficialRegulator(item) || isOfficialFiling(item, company)
}
