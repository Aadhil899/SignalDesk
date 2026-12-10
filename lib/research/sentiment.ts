import type { HeadlineSentiment, Source } from '@/lib/types'

const POSITIVE_TERMS =
  /\b(grow(?:s|th|ing)?|increase(?:s|d)?|rise|rises|rose|gain(?:s|ed)?|beat|beats|beating|strong|record|win|wins|won|upgrade(?:d)?|surge|expan(?:d|ds|ded|sion)|improv(?:e|es|ed)|positive|recover(?:y|ies|ed)?|dividend|order win)\b/gi
const NEGATIVE_TERMS =
  /\b(fall|falls|fell|decline(?:s|d)?|drop(?:s|ped)?|miss(?:es|ed)?|weak|loss(?:es)?|cut(?:s|ting)?|downgrade(?:d)?|fraud|probe|raid(?:s|ed)?|arrest(?:s|ed)?|debt|default(?:s|ed)?|risk|warning|delay(?:ed)?|layoffs?|negative|crash|slump|decrease(?:d)?)\b/gi

function classifyTitle(title: string): HeadlineSentiment['tone'] {
  const positive = title.match(POSITIVE_TERMS)?.length ?? 0
  const negative = title.match(NEGATIVE_TERMS)?.length ?? 0
  if (positive > negative) return 'positive'
  if (negative > positive) return 'negative'
  return 'neutral'
}

export function scoreHeadlineSentiment(sources: readonly Source[]): HeadlineSentiment {
  const headlines = sources
    .filter((source) => source.kind === 'news')
    .map((source) => ({
      sourceId: source.id,
      title: source.title,
      publisher: source.publisher,
      tone: classifyTitle(source.title),
    }))
  const positive = headlines.filter(({ tone }) => tone === 'positive').length
  const negative = headlines.filter(({ tone }) => tone === 'negative').length
  const neutral = headlines.length - positive - negative
  const netScore = headlines.length === 0 ? 0 : Math.round(((positive - negative) / headlines.length) * 100)

  return {
    tone: netScore > 0 ? 'positive' : netScore < 0 ? 'negative' : 'neutral',
    netScore,
    positive,
    neutral,
    negative,
    headlines,
  }
}
