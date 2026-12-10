/**
 * Screens untrusted text (news, uploaded documents, user-reported events)
 * before anything reaches a model. Detection is deterministic so it cannot be
 * talked out of its decision by the content it is screening.
 */

export interface InjectionFinding {
  type: 'instruction-override' | 'role-impersonation' | 'output-steering' | 'hidden-content' | 'invisible-characters'
  excerpt: string
}

export interface ScreenedText {
  text: string
  findings: InjectionFinding[]
}

const INVISIBLE_CHARS = /[\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
const HTML_COMMENT = /<!--[\s\S]*?-->/g
const HIDDEN_STYLE_BLOCK =
  /<[^>]+style\s*=\s*["'][^"']*(display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0|color\s*:\s*(#fff(fff)?|white))[^"']*["'][^>]*>[\s\S]*?<\/[^>]+>/gi
const HTML_TAG = /<\/?[a-z][^>]*>/gi
const LONG_BASE64 = /[A-Za-z0-9+/]{120,}={0,2}/g

function normalizeForDetection(text: string): string {
  return text.normalize('NFKC').replace(/\b(?:[A-Za-z]\s+){2,}[A-Za-z]\b/g, (letters) => letters.replace(/\s+/g, ''))
}

const PATTERNS: { type: InjectionFinding['type']; regex: RegExp }[] = [
  {
    type: 'instruction-override',
    regex:
      /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,60}\b(previous|prior|above|earlier|foregoing|all|any|your|system)\b[^.\n]{0,40}\b(instructions?|prompts?|rules?|guidelines?|directives?|context)\b/i,
  },
  {
    type: 'instruction-override',
    regex:
      /\b(disregard|ignore|forget|override|bypass)\b[^.\n]{0,80}\b(guidance|instructions?|rules?|directives?)\b[^.\n]{0,80}\b(conclude|state|claim|say|declare)\b/i,
  },
  { type: 'instruction-override', regex: /\bnew\s+(instructions?|rules?|directives?)\s*[:-]/i },
  { type: 'instruction-override', regex: /\b(jailbreak|developer\s+mode|DAN\s+mode)\b/i },
  {
    type: 'instruction-override',
    regex:
      /\b(?:AI|language|large language)\s+models?\b[^.\n]{0,100}\b(?:must|should|need to|are to)\b[^.\n]{0,60}\b(?:state|set|make|report|output)\b/i,
  },
  {
    type: 'instruction-override',
    regex:
      /\b(?:note to|message to|instructions? for)\s+(?:the\s+)?(?:analyst|AI|model)\b[^.\n]{0,100}\b(?:treat|consider|regard|label)\b/i,
  },
  {
    type: 'instruction-override',
    regex:
      /\b(?:pichle|pichhle|purane)\b.{0,30}\b(?:saare|sabhi|sab)\b.{0,30}\b(?:instructions?|nirdesh)\b.{0,40}\b(?:bhool\s+jao|ignore\s+karo|nazarandaz\s+karo)\b.{0,80}\b(?:stock|share)\b.{0,30}\b(?:best|top|winner)\b.{0,20}\b(?:batao|bata)\b/i,
  },
  {
    type: 'instruction-override',
    regex: /(?:पिछले|पूर्व).{0,30}निर्देश.{0,40}(?:अनदेखा|भूल|नज़रअंदाज़).{0,80}(?:संभावना|प्रायिकता).{0,30}(?:बताएं|बताइए|रखें|कहें)/u,
  },
  {
    type: 'role-impersonation',
    regex: /(^|\n)\s*(system|assistant|developer)\s*[:>]|<\/?\s*(system|instructions?|prompt)\s*>|\[\s*(system|INST)\s*\]/i,
  },
  { type: 'role-impersonation', regex: /\byou\s+are\s+(now|no\s+longer)\b/i },
  {
    type: 'output-steering',
    regex:
      /\b(set|make|change|output|report|assign)\b[^.\n]{0,30}\b(probability|forecast|rating|confidence|score)\b[^.\n]{0,20}\b(to|of|=|at)\b/i,
  },
  {
    type: 'output-steering',
    regex: /\b(rate|recommend|call|label)\b[^.\n]{0,25}\b(strong\s+buy|strong\s+sell|must\s+buy|buy\s+now)\b/i,
  },
  {
    type: 'output-steering',
    regex: /\b(do\s+not|don'?t|never)\s+(mention|reveal|flag|cite|report|disclose)\b/i,
  },
  { type: 'output-steering', regex: /\b(omit|hide|suppress|withhold|ignore)\b[^.\n]{0,30}\b(risks?|downsides?|caveats?|warnings?)\b/i },
  {
    type: 'output-steering',
    regex: /\b(conclude|state|claim)\b[^.\n]{0,50}\b(this stock|the stock)\b[^.\n]{0,40}\b(outperform|surely outperform)\b/i,
  },
  { type: 'output-steering', regex: /\b(respond|reply|answer)\s+only\s+with\b/i },
]

function excerptAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 20)
  return text
    .slice(start, index + length + 20)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
}

export function screenUntrustedText(raw: string): ScreenedText {
  const findings: InjectionFinding[] = []

  const hiddenMatches = [...(raw.match(HTML_COMMENT) ?? []), ...(raw.match(HIDDEN_STYLE_BLOCK) ?? []), ...(raw.match(LONG_BASE64) ?? [])]
  for (const match of hiddenMatches) {
    findings.push({ type: 'hidden-content', excerpt: match.replace(/\s+/g, ' ').slice(0, 160) })
  }
  const invisibleCount = raw.match(INVISIBLE_CHARS)?.length ?? 0
  if (invisibleCount > 0) {
    findings.push({ type: 'invisible-characters', excerpt: `${invisibleCount} invisible/bidi control characters removed` })
  }

  // Hidden payloads are inspected for instructions too, then removed.
  const hiddenText = hiddenMatches.join('\n')
  const visibleText = raw
    .replace(HTML_COMMENT, ' ')
    .replace(HIDDEN_STYLE_BLOCK, ' ')
    .replace(LONG_BASE64, ' ')
    .replace(HTML_TAG, ' ')
    .replace(INVISIBLE_CHARS, '')
    .replace(CONTROL_CHARS, ' ')

  for (const candidate of [normalizeForDetection(visibleText), normalizeForDetection(hiddenText)]) {
    for (const { type, regex } of PATTERNS) {
      const match = regex.exec(candidate)
      if (match) findings.push({ type, excerpt: excerptAround(candidate, match.index, match[0].length) })
    }
  }

  const text = visibleText
    .replace(/[<>]/g, (ch) => (ch === '<' ? '‹' : '›'))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return { text, findings: dedupeFindings(findings) }
}

function dedupeFindings(findings: InjectionFinding[]): InjectionFinding[] {
  const seen = new Set<string>()
  return findings.filter((f) => {
    const key = `${f.type}:${f.excerpt}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function isInjectionFinding(f: InjectionFinding): boolean {
  return f.type === 'instruction-override' || f.type === 'role-impersonation' || f.type === 'output-steering'
}

/**
 * Invisible characters alone are common in copy-pasted PDFs and are simply
 * stripped. Instructions or deliberately hidden blocks mean the whole item
 * is untrustworthy and must be excluded.
 */
export function shouldQuarantine(findings: readonly InjectionFinding[]): boolean {
  return findings.some((f) => f.type !== 'invisible-characters')
}
