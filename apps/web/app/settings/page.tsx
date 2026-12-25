import Link from 'next/link'
import { creditBalance, listUserPosts, listVoiceInfo, sharedDb } from '@shorts/db'
import { ffmpegAvailable } from '@shorts/providers'
import { VOICE_PROMPTS } from '@shorts/video'
import { accountsOf, currentUser } from '@/lib/accounts'
import { Crumb } from '../_components/Crumb'
import { platformName } from '../_lib/types'
import { AccountDanger, NotifyToggles } from './SettingsForms'
import { VoiceCard } from './VoiceCard'

export const dynamic = 'force-dynamic'

export default async function Settings() {
  const user = await currentUser()
  const db = sharedDb()
  const [accounts, micros, posts, voice, canClone] = await Promise.all([accountsOf(user.id), creditBalance(db, user.id), listUserPosts(db, user.id), listVoiceInfo(db, user.id), process.env.POLLINATIONS_API_KEY ? ffmpegAvailable() : false])
  const waiting = posts.filter((p) => p.status === 'queued').length
  return (
    <main className="wrap">
      <Crumb>Account</Crumb>
      <div className="ph"><div><h1>Settings</h1></div></div>
      <div className="stack">
        <div className="grid g2">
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
        {/* Notifications (and their bell) start once a channel is linked. */}
        {accounts.length > 0 && (
        <div className="card">
          <h2 className="sec-t">Notifications</h2>
          <NotifyToggles ready={user.notifyPrefs.ready !== false} posted={user.notifyPrefs.posted !== false} />
        </div>)}
        <div className="card">
          <VoiceCard initial={{ enabled: voice.every((v) => v.enabled), useWhere: voice[0]?.useWhere ?? '', voices: voice.map((v) => ({ lang: v.lang, source: v.source, seconds: v.seconds, createdAt: v.createdAt.toISOString() })) }} prompts={VOICE_PROMPTS} canClone={canClone} />
        </div>
        <div className="card">
          <h2 className="sec-t">Credits and usage</h2>
          <p className="mute" style={{ margin: '0 0 14px' }}>{(micros / 1e6).toFixed(2)} credits left</p>
          <Link className="btn secondary" href="/usage">See usage</Link>
        </div>
        </div>
        <AccountDanger channels={accounts.map((a) => a.title)} waiting={waiting} credits={micros / 1e6} />
      </div>
    </main>
  )
}
