import Link from 'next/link'
import { BASIC_SHORT_CREDITS } from '@shorts/core'
import { creditBalance, sharedDb } from '@shorts/db'
import { accountsOf, currentUser, redirectUri, toView, youtubeConfig } from '@/lib/accounts'
import { Avatar } from './_components/Avatar'
import { Crumb } from './_components/Crumb'
import { Flash } from './_components/Flash'
import { GiftDialog } from './_components/GiftDialog'
import { fmt, platformName, profileReady } from './_lib/types'

export const dynamic = 'force-dynamic'

export default async function Home({ searchParams }: { searchParams: Promise<{ yt_error?: string; gift?: string }> }) {
  const { yt_error, gift } = await searchParams
  const user = await currentUser()
  const accounts = (await accountsOf(user.id)).map(toView)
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
      <Crumb>{accounts.length ? 'Link channel' : 'Get started'}</Crumb>
      <div className="ph"><div>
        <h1>{accounts.length ? 'Your channels' : `Welcome${first ? `, ${first}` : ''}`}</h1>
        {accounts.length === 0 && <p>{`Link a channel to start. The first one gives you 1 free credit, enough for about ${Math.floor(1 / BASIC_SHORT_CREDITS)} Basic shorts.`}</p>}
      </div></div>

      {accounts.length > 0 && (
        <div className="stack" style={{ marginBottom: 20 }}>
          {accounts.map((a) => (
            <div key={a.id} className="card">
              <div className="line" style={{ flexWrap: 'nowrap' }}>
                <Avatar src={a.info.thumbnail} name={a.title} size="lg" square />
                <div className="grow">
                  <b style={{ fontSize: 18 }}>{a.title}</b>
                  <div className="small mute">{platformName(a.platform)}{a.handle ? ` · ${a.handle}` : ''}</div>
                </div>
                <span className={'pill dot ' + (a.status === 'connected' ? '' : 'warn')}>{a.status === 'connected' ? 'Connected' : a.status === 'disconnected' ? 'Not connected' : 'Reconnect needed'}</span>
              </div>
              <div className="cstats">
                <div><span>Subscribers</span><b>{fmt(a.info.subscribers)}</b></div>
                <div><span>Videos</span><b>{fmt(a.info.videos)}</b></div>
                <div><span>Profile</span><b>{profileReady(a.profile) ? 'Ready' : 'Not set up yet'}</b></div>
              </div>
            </div>))}
          <div className="card">
            <div className="line" style={{ flexWrap: 'nowrap' }}>
              <div className="avatar lg sq ig" aria-hidden="true">I</div>
              <div className="grow">
                <b style={{ fontSize: 18 }}>Instagram</b>
                <div className="small mute">Instagram · Connect to post Reels too</div>
              </div>
              <span className="pill plain dashed">Coming soon</span>
            </div>
            <div className="cstats"><div><span>Account type</span><b>Not linked yet</b></div></div>
          </div>
        </div>)}

      {accounts.length > 0 ? (
        <div className="btns">
          {accounts.map((a, n) => <Link key={a.id} className={n === 0 ? 'btn' : 'btn secondary'} href={`/accounts/${a.id}`}>Open {a.title}</Link>)}
          {configured ? <a className="btn secondary" href="/api/oauth/youtube/start">Add a YouTube channel</a> : <button className="btn secondary" disabled>Add a YouTube channel</button>}
          <button className="btn secondary" disabled title="Coming soon">Connect Instagram</button>
        </div>
      ) : (
      <div className="grid g2">
        <div className="card">
          <h2 className="sec-t">YouTube</h2>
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
      )}
    </main>
  )
}
