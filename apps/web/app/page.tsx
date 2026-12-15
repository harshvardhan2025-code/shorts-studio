import Link from 'next/link'
import { listAccounts, sharedDb } from '@shorts/db'
import { currentUser, redirectUri, toView, youtubeConfig } from '@/lib/accounts'
import { Avatar } from './_components/Avatar'
import { Flash } from './_components/Flash'
import { fmt, platformName, profileReady } from './_lib/types'

export const dynamic = 'force-dynamic'

export default async function Home({ searchParams }: { searchParams: Promise<{ yt_error?: string }> }) {
  const { yt_error } = await searchParams
  const user = await currentUser()
  const accounts = (await listAccounts(sharedDb(), user.id)).map(toView)
  const since = new Date(user.createdAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
  const configured = !!youtubeConfig()

  return (
    <div className="wrap">
      {yt_error && <Flash ok={false}>{yt_error}</Flash>}

      <div className="eyebrow" style={{ marginBottom: 10 }}>Your account</div>
      <div className="card ucard">
        <Avatar name={user.email} size="lg" />
        <div className="meta"><b>{user.email}</b><span className="small mute">Signed in on this device. Login and billing come later.</span></div>
        <div className="kv">
          <div><b style={{ textTransform: 'capitalize' }}>{user.plan}</b><span>plan</span></div>
          <div><b>{user.credits}</b><span>credits</span></div>
          <div><b>{accounts.length}</b><span>connected {accounts.length === 1 ? 'account' : 'accounts'}</span></div>
          <div><b>{since}</b><span>member since</span></div>
        </div>
      </div>

      <div className="tree">
      <div className="tree-h">
        <div>
          <div className="eyebrow">Connected accounts</div>
          <h2 style={{ margin: '2px 0 0', fontSize: 20 }}>{accounts.length ? 'Pick an account to work on' : 'Connect your first account'}</h2>
          <p className="small mute" style={{ margin: '4px 0 0' }}>Each YouTube channel or Instagram account has its own profile, topics and shorts, because each audience is different.</p>
        </div>
        {configured && accounts.length > 0 && <a className="btn secondary" href="/api/oauth/youtube/start">+ Connect a YouTube channel</a>}
      </div>

      {accounts.length === 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="sec-t">How it works</div>
          <ul className="steps">
            <li><span className="b">1</span><div><b>Connect</b> a YouTube channel (Instagram comes next).<div className="small mute">The app reads your channel to fill in what it can.</div></div></li>
            <li><span className="b">2</span><div><b>Complete the profile</b> for that account: niche, audience, language, tone.</div></li>
            <li><span className="b">3</span><div><b>Run the pipeline.</b> It researches trends, writes scripts, produces shorts and checks them.</div></li>
            <li><span className="b">4</span><div><b>Schedule</b> the ones you like. This is the only manual step.</div></li>
          </ul>
        </div>
      )}

      <div className="grid g3">
        {accounts.map((a) => (
          <div key={a.id} className={'card acard ' + (a.platform === 'youtube' ? 'yt' : 'ig')}>
            <div className="row">
              <span className={'pill ' + (a.platform === 'youtube' ? 'yt' : 'ig')}>{platformName(a.platform)}</span>
              <span className={'pill ' + (a.status === 'connected' ? 'ok' : 'warn')}>{a.status === 'connected' ? 'Connected' : a.status === 'disconnected' ? 'Disconnected' : 'Reconnect needed'}</span>
            </div>
            <div className="row" style={{ justifyContent: 'flex-start', gap: 14 }}>
              <Avatar src={a.info.thumbnail} name={a.title} size="lg" />
              <div style={{ minWidth: 0 }}><b style={{ fontSize: 17 }}>{a.title}</b><div className="mute small">{a.handle ?? ''}</div></div>
            </div>
            <div className="stats">
              <div className="stat"><b>{fmt(a.info.subscribers)}</b><span>subscribers</span></div>
              <div className="stat"><b>{fmt(a.info.videos)}</b><span>videos</span></div>
              <div className="stat"><b>{fmt(a.info.views)}</b><span>views</span></div>
            </div>
            <div className="row">
              {profileReady(a.profile) ? <span className="small mute">Profile ready</span> : <span className="small" style={{ color: 'var(--warn)' }}>Profile needs a niche</span>}
              <Link className="btn sm" href={`/accounts/${a.id}`}>Open →</Link>
            </div>
          </div>
        ))}

        <div className="card acard new">
          <span className="pill yt">YouTube</span>
          <div><b>{accounts.some((a) => a.platform === 'youtube') ? 'Add another channel' : 'Connect a channel'}</b>
            <div className="small mute" style={{ marginTop: 4 }}>Read your channel and upload shorts as private videos with a scheduled publish time.</div></div>
          {configured ? <a className="btn yt" href="/api/oauth/youtube/start">Connect YouTube</a> : <button className="btn secondary" disabled>Connect YouTube</button>}
          {!configured && (
            <details open={accounts.length === 0}><summary>Set up Google access first</summary>
              <ol className="how">
                <li>Create a Google Cloud project and enable <b>YouTube Data API v3</b>.</li>
                <li>Set up the OAuth consent screen (External, Testing), add your account as a test user and add the <code>youtube.upload</code> and <code>youtube.readonly</code> scopes.</li>
                <li>Create an OAuth client (Web application) with redirect URI <code>{redirectUri()}</code></li>
                <li>Put the client ID and secret in <code>apps/web/.env.local</code> and restart <code>pnpm dev</code>.</li>
              </ol>
              <p className="small mute">Full guide: docs/youtube-integration.md</p></details>)}
        </div>

        <div className="card acard new">
          <span className="pill ig">Instagram</span>
          <div><b>Connect an account</b>
            <div className="small mute" style={{ marginTop: 4 }}>Business or Creator accounts only. It gets its own profile, separate from YouTube.</div></div>
          <button className="btn secondary" disabled>Coming next</button>
        </div>
      </div>
      </div>
    </div>
  )
}
