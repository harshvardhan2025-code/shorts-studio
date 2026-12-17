import './globals.css'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { creditBalance, sharedDb } from '@shorts/db'
import { currentUser } from '@/lib/accounts'

export const metadata = { title: 'AI Shorts Creator' }

export const dynamic = 'force-dynamic'

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser().catch(() => null)
  const email = user?.email ?? null
  const balance = user ? await creditBalance(sharedDb(), user.id).catch(() => null) : null
  // Placeholder content only when neither real scripts (Gemini) nor real media (Pollinations) are connected.
  const sample = process.env.PROVIDERS !== 'real' && !process.env.GEMINI_API_KEY && !process.env.POLLINATIONS_API_KEY
  return (
    <html lang="en">
      <body>
        <header className="top"><div className="in">
          <Link href="/" className="brand"><span className="logo">▶</span>AI Shorts Creator</Link>
          <span className="sp" />
          {balance !== null && <Link href="/usage" className="toplink" title="Credits and spend per model">Usage <b>{(balance / 1e6).toFixed(2)}</b> credits</Link>}
          {email && <Link href="/" className="userchip" title="Your account"><i>{email[0]!.toUpperCase()}</i>{email}</Link>}
          {sample && <span className="mode" title="No AI or video provider keys are connected, so generated topics and shorts are placeholders">Sample data mode</span>}
        </div></header>
        {children}
      </body>
    </html>
  )
}
