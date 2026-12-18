import './globals.css'
import { Sora } from 'next/font/google'
import type { ReactNode } from 'react'
import { creditBalance, sharedDb, unreadCount } from '@shorts/db'
import { accountsOf } from '@/lib/accounts'
import { findUser } from '@/lib/session'
import { TopBar } from './_components/TopBar'

export const metadata = { title: 'Shorts Studio' }
export const dynamic = 'force-dynamic'

const sora = Sora({ subsets: ['latin', 'latin-ext'], variable: '--font-sora' })

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await findUser().catch(() => undefined)
  const db = user ? sharedDb() : null
  const [accounts, micros, unread] = user && db
    ? await Promise.all([accountsOf(user.id), creditBalance(db, user.id), unreadCount(db, user.id)])
    : [[], 0, 0]
  // Placeholder content only when no AI key (Pollinations or Gemini) is connected.
  const sample = process.env.PROVIDERS !== 'real' && !process.env.GEMINI_API_KEY && !process.env.POLLINATIONS_API_KEY
  const linked = accounts.length > 0
  return (
    // Browser extensions such as Dark Reader add attributes to <html> before React loads. This ignores differences on
    // this element's own attributes only; everything inside is still checked.
    <html lang="en" className={sora.variable} suppressHydrationWarning>
      <body>
        <TopBar user={user ? { name: user.name, email: user.email } : null} linked={linked} balance={linked || micros !== 0 ? micros / 1e6 : null} unread={unread} sample={sample} />
        {children}
      </body>
    </html>
  )
}
