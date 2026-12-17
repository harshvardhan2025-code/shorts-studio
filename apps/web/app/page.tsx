import Link from 'next/link'
import { BASIC_SHORT_CREDITS } from '@shorts/core'
import { creditBalance, listAccounts, sharedDb } from '@shorts/db'
import { currentUser, redirectUri, toView, youtubeConfig } from '@/lib/accounts'
import { Avatar } from './_components/Avatar'
import { Flash } from './_components/Flash'
import { GiftDialog } from './_components/GiftDialog'
import { fmt, platformName, profileReady } from './_lib/types'

export const dynamic = 'force-dynamic'

export default async function Home({ searchParams }: { searchParams: Promise<{ yt_error?: string; gift?: string }> }) {
  const { yt_error, gift } = await searchParams
  const user = await currentUser()
  const accounts = (await listAccounts(sharedDb(), user.id)).map(toView)
  const configured = !!youtubeConfig()
  const gifted = accounts.find((a) => a.id === gift)
  const balance = gifted ? (await creditBalance(sharedDb(), user.id)) / 1e6 : 0
  const first = user.name.split(' ')[0]
  const connect = configured
    ? <a className="btn" href="/api/oauth/youtube/start">Connect YouTube</a>
    : <button className="btn" disabled>Connect YouTube</button>

  return (
    <main className="wrap">
      {yt_error && <Flash ok={false}>{yt_error}</Flash>}
      {gifted && <GiftDialog accountId={gifted.id} title={gifted.title} balance={balance} />}
      <div className="ph"><div>
        <h1>{accounts.length ? 'Your channels' : `Welcome${first ? `, ${first}` : ''}`}</h1>
        <p>{accounts.length ? 'Each channel has its own profile, runs and shorts.' : `Link a channel to start. The first one gives you 1 free credit, enough for about ${Math.floor(1 / BASIC_SHORT_CREDITS)} Basic shorts.`}</p>
      </div></div>

      {accounts.length > 0 && (
        <div className="stack" style={{ marginBottom: 20 }}>
          {accounts.map((a) => (
            <div key={a.id} className="card line">
              <Avatar src={a.info.thumbnail} name={a.title} size="lg" />
              <div className="grow">
                <b>{a.title}</b>
                <div className="small mute">{platformName(a.platform)}{a.handle ? ` · ${a.handle}` : ''} · {fmt(a.info.subscribers)} subscribers · {fmt(a.info.videos)} videos</div>
                {!profileReady(a.profile) && <div className="small mute">Profile needs a niche</div>}
              </div>
              <span className={'pill ' + (a.status === 'connected' ? 'ok' : 'warn')}>{a.status === 'connected' ? 'Connected' : a.status === 'disconnected' ? 'Not connected' : 'Reconnect needed'}</span>
              <Link className="btn" href={`/accounts/${a.id}`}>Open {a.title}</Link>
            </div>))}
        </div>)}

      <div className="grid g2">
        <div className="card">
          <h2 className="sec-t">{accounts.length ? 'Add a YouTube channel' : 'YouTube'}</h2>
          <p className="small mute">The app reads your channel to fill in the profile, and uploads the shorts you choose.</p>
          {connect}
          {!configured && (
            <p className="small mute" style={{ marginTop: 12 }}>Google access is not set up: add the client ID and secret to <code>apps/web/.env.local</code> with redirect URI <code>{redirectUri()}</code>.</p>)}
        </div>
        <div className="card">
          <h2 className="sec-t">Instagram <span className="pill plain">Coming soon</span></h2>
          <p className="small mute">Posting Reels to a Creator or Business account is on the way.</p>
          <button className="btn secondary" disabled>Connect Instagram</button>
        </div>
      </div>
    </main>
  )
}
