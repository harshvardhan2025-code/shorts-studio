import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { currentUser, ownedAccount, toView } from '@/lib/accounts'
import { Avatar } from '../../_components/Avatar'
import { Nav } from '../../_components/Nav'
import { platformName, profileReady } from '../../_lib/types'

export const dynamic = 'force-dynamic'

export default async function AccountLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await params).id)
  if (!account) notFound()
  const a = toView(account)
  const user = await currentUser()

  return (
    <div className="wrap">
      <div className="shell">
        <aside className="side">
          <div className="crumbs"><Link href="/">{user.email}</Link><span>›</span><b>{a.title}</b></div>
          <div className="who">
            <Avatar src={a.info.thumbnail} name={a.title} />
            <div style={{ minWidth: 0 }}>
              <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.title}</b>
              <span className={'pill ' + (a.platform === 'youtube' ? 'yt' : 'ig')} style={{ marginTop: 4 }}>{platformName(a.platform)}</span>
            </div>
          </div>
          <Nav id={a.id} profileIncomplete={!profileReady(a.profile)} />
        </aside>
        <main>
          {a.status !== 'connected' && (
            <div className="banner warn">
              <span>This account is {a.status === 'disconnected' ? 'disconnected' : 'no longer authorised'}. Your profile is safe, but running and scheduling are paused until you reconnect.</span>
              {a.platform === 'youtube' && <a className="btn sm yt" href="/api/oauth/youtube/start">Reconnect</a>}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  )
}
