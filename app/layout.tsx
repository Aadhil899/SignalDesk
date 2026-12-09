import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google'
import './globals.css'

// Pages are rendered per request so the CSP nonce issued in proxy.ts can be applied to Next's inline scripts.
export const dynamic = 'force-dynamic'

const plexSans = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-plex-sans' })
const plexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-plex-mono' })

export const metadata: Metadata = {
  title: 'Signal Desk — Evidence-first stock research for new investors',
  description:
    'A multi-agent research desk for Indian equities: bull, bear and quant analysts debate cited evidence, a judge issues a calibrated forecast, and a risk engine builds a paper portfolio.',
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#0b5560',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`bg-background ${plexSans.variable} ${plexMono.variable}`}>
      <body className="font-sans antialiased">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
