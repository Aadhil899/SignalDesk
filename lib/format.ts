const inrFormatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const priceFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })

export const formatInr = (value: number) => inrFormatter.format(value)
export const formatPrice = (value: number) => priceFormatter.format(value)
export const formatPct = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`
export const formatSignedPct = (value: number, digits = 1) => `${value >= 0 ? '+' : ''}${formatPct(value, digits)}`
export const formatDateTime = (iso: string) => `${dateTimeFormatter.format(new Date(iso))} IST`
