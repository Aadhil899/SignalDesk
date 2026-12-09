export interface Company {
  symbol: string
  name: string
  sector: string
}

/**
 * A curated 23-company subset of the NIFTY 50, covering every sector the risk
 * engine models. A fixed universe keeps sector mapping exact (no extra API
 * calls) and lets the server reject any unknown ticker outright.
 */
export const UNIVERSE: readonly Company[] = [
  { symbol: 'RELIANCE', name: 'Reliance Industries', sector: 'Energy' },
  { symbol: 'ONGC', name: 'Oil and Natural Gas Corporation', sector: 'Energy' },
  { symbol: 'TCS', name: 'Tata Consultancy Services', sector: 'IT' },
  { symbol: 'INFY', name: 'Infosys', sector: 'IT' },
  { symbol: 'WIPRO', name: 'Wipro', sector: 'IT' },
  { symbol: 'HDFCBANK', name: 'HDFC Bank', sector: 'Financials' },
  { symbol: 'ICICIBANK', name: 'ICICI Bank', sector: 'Financials' },
  { symbol: 'SBIN', name: 'State Bank of India', sector: 'Financials' },
  { symbol: 'AXISBANK', name: 'Axis Bank', sector: 'Financials' },
  { symbol: 'BAJFINANCE', name: 'Bajaj Finance', sector: 'Financials' },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel', sector: 'Telecom' },
  { symbol: 'ITC', name: 'ITC', sector: 'Consumer Staples' },
  { symbol: 'HINDUNILVR', name: 'Hindustan Unilever', sector: 'Consumer Staples' },
  { symbol: 'TITAN', name: 'Titan Company', sector: 'Consumer Discretionary' },
  { symbol: 'MARUTI', name: 'Maruti Suzuki', sector: 'Auto' },
  { symbol: 'M&M', name: 'Mahindra & Mahindra', sector: 'Auto' },
  { symbol: 'LT', name: 'Larsen & Toubro', sector: 'Industrials' },
  { symbol: 'ULTRACEMCO', name: 'UltraTech Cement', sector: 'Materials' },
  { symbol: 'ASIANPAINT', name: 'Asian Paints', sector: 'Materials' },
  { symbol: 'SUNPHARMA', name: 'Sun Pharmaceutical', sector: 'Healthcare' },
  { symbol: 'NTPC', name: 'NTPC', sector: 'Utilities' },
  { symbol: 'POWERGRID', name: 'Power Grid Corporation', sector: 'Utilities' },
  { symbol: 'DLF', name: 'DLF', sector: 'Realty' },
]

const BY_SYMBOL = new Map(UNIVERSE.map((company) => [company.symbol, company]))

export const UNIVERSE_SYMBOLS = UNIVERSE.map((c) => c.symbol) as [string, ...string[]]

export function findCompany(symbol: string): Company | undefined {
  return BY_SYMBOL.get(symbol)
}

/** Yahoo Finance uses the `.NS` suffix for NSE listings. */
export function toYahooSymbol(symbol: string): string {
  return symbol.startsWith('^') ? symbol : `${symbol}.NS`
}
