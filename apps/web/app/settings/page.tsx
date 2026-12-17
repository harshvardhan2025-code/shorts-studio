import Link from 'next/link'
import { creditBalance, listAccounts, listUserPosts, sharedDb } from '@shorts/db'
import { currentUser } from '@/lib/accounts'
import { platformName } from '../_lib/types'
import { AccountDanger, NotifyToggles } from './SettingsForms'

export const dynamic = 'force-dynamic'

export default async function Settings() {
  const user = await currentUser()
  const db = sharedDb()
  const [accounts, micros, posts] = await Promise.all([listAccounts(db, user.id), creditBalance(db, user.id), listUserPosts(db, user.id)])
  const waiting = posts.filter((p) => p.status === 'queued').length
  return (
    <main className="wrap">
      <div className="ph"><div><h1>Settings</h1></div></div>
      <div className="stack">
        <div className="card">
          <h2 className="sec-t">Profile</h2>
          <dl className="kv"><dt>Name</dt><dd>{user.name || 'Not set'}</dd><dt>Email</dt><dd>{user.email}</dd><dt>Sign-in</dt><dd>Google. Email code: coming soon.</dd></dl>
        </div>
        <div className="card">
          <h2 className="sec-t">Connected accounts</h2>
          {accounts.map((a) => (
            <div key={a.id} className="line sub">
              <div className="grow"><b>{a.title}</b><div className="small mute">{platformName(a.platform)}</div></div>
              <span className={'pill ' + (a.status === 'connected' ? 'ok' : 'warn')}>{a.status === 'connected' ? 'Connected' : 'Not connected'}</span>
              <Link className="btn secondary sm" href={`/accounts/${a.id}`}>Manage {a.title}</Link>
            </div>))}
          <div className="line sub" style={{ marginBottom: 0 }}><div className="grow"><b>Instagram</b></div><span className="pill plain">Coming soon</span></div>
          {accounts.length === 0 && <Link className="btn" href="/" style={{ marginTop: 12 }}>Connect a channel</Link>}
        </div>
        <div className="card">
          <h2 className="sec-t">Notifications</h2>
          <NotifyToggles ready={user.notifyPrefs.ready !== false} posted={user.notifyPrefs.posted !== false} />
        </div>
        <div className="card line">
          <div className="grow"><h2 className="sec-t" style={{ margin: 0 }}>Credits and usage</h2><div className="small mute">{(micros / 1e6).toFixed(2)} credits</div></div>
          <Link className="btn secondary" href="/usage">See usage</Link>
        </div>
        <AccountDanger channels={accounts.map((a) => a.title)} waiting={waiting} credits={micros / 1e6} />
      </div>
    </main>
  )
}
