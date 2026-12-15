import './globals.css'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { currentUser } from '@/lib/accounts'

export const metadata = { title: 'AI Shorts Creator' }

export const dynamic = 'force-dynamic'

export default async function RootLayout({ children }: { children: ReactNode }) {
  const email = await currentUser().then((u) => u.email).catch(() => null)
  const sample = process.env.PROVIDERS !== 'real'
  return (
    <html lang="en">
      <body>
        <header className="top"><div className="in">
          <Link href="/" className="brand"><span className="logo">▶</span>AI Shorts Creator</Link>
          <span className="sp" />
          {email && <Link href="/" className="userchip" title="Your account"><i>{email[0]!.toUpperCase()}</i>{email}</Link>}
          {sample && <span className="mode" title="No AI or video provider keys are connected, so generated topics and shorts are placeholders">Sample data mode</span>}
        </div></header>
        {children}
      </body>
    </html>
  )
}
