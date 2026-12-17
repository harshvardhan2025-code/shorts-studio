import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { ownedAccount, toView } from '@/lib/accounts'
import { Nav } from '../../_components/Nav'
import { platformName, profileReady } from '../../_lib/types'

export const dynamic = 'force-dynamic'

export default async function AccountLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await params).id)
  if (!account) notFound()
  const a = toView(account)
  return (
    <div className="shell">
      <aside className="side">
        <div className="who"><b style={{ color: 'var(--ink)' }}>{a.title}</b><div className="tiny">{platformName(a.platform)}</div></div>
        <Nav id={a.id} profileIncomplete={!profileReady(a.profile)} />
      </aside>
      <main>
        {a.status !== 'connected' && (
          <div className="banner warn">
            <span>{a.status === 'disconnected' ? 'This channel is not connected.' : 'YouTube access expired.'} Scheduled shorts are paused until you reconnect.</span>
            <a className="btn sm" href="/api/oauth/youtube/start">Reconnect YouTube</a>
          </div>)}
        {children}
      </main>
    </div>
  )
}
