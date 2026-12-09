import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'

const MAX_AGE_MS = 24 * 60 * 60 * 1000

function configuredSecret(): string | undefined {
  return process.env.FORECAST_SIGNING_SECRET || undefined
}

/** True when a signing secret is configured, so forecasts are signed and verified. */
export function isSigningEnabled(): boolean {
  return configuredSecret() !== undefined
}

function mac(secret: string, symbol: string, probability: number, issuedAt: number): string {
  return createHmac('sha256', secret)
    .update(`${symbol}|${probability.toFixed(4)}|${issuedAt}`)
    .digest('hex')
}

/** Binds a forecast to its symbol and time with an HMAC so clients cannot invent probabilities. */
export function signForecast(symbol: string, probability: number, now = Date.now(), secret = configuredSecret()): string | undefined {
  if (!secret) return undefined
  return `${now}.${mac(secret, symbol, probability, now)}`
}

export function verifyForecast(
  symbol: string,
  probability: number,
  token: string | undefined,
  now = Date.now(),
  secret = configuredSecret(),
): boolean {
  if (!secret || !token) return false
  const [issuedRaw, signature = ''] = token.split('.')
  const issuedAt = Number(issuedRaw)
  if (!Number.isFinite(issuedAt) || issuedAt > now + 60_000 || now - issuedAt > MAX_AGE_MS) return false

  const expected = Buffer.from(mac(secret, symbol, probability, issuedAt))
  const actual = Buffer.from(signature)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}
