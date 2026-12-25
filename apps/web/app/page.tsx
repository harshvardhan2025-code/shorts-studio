import Link from 'next/link'
import { BASIC_SHORT_CREDITS } from '@shorts/core'
import { creditBalance, sharedDb } from '@shorts/db'
import { accountsOf, currentUser, redirectUri, toView, youtubeConfig } from '@/lib/accounts'
import { Avatar } from './_components/Avatar'
import { Crumb } from './_components/Crumb'
import { Flash } from './_components/Flash'
import { GiftDialog } from './_components/GiftDialog'
import { RunSetup } from './_components/RunSetup'
import { InstagramLogo, YouTubeLogo } from './_components/BrandIcons'
import { AddChannel } from './_components/AddChannel'
import { RecentShorts, type RecentShort } from './_components/RecentShorts'
import { library } from '@/lib/library'
import { lastTestRunId, testLibrary, testSetup } from '@/lib/test-runs'
import { runSetup } from '@/lib/setup'
import { fmt, platformName, profileReady } from './_lib/types'

export const dynamic = 'force-dynamic'

export default async function Home({ searchParams }: { searchParams: Promise<{ yt_error?: string; gift?: string; welcome?: string; test?: string }> }) {
  const { yt_error, gift, welcome, test } = await searchParams
  const user = await currentUser()
  const owned = await accountsOf(user.id)
  const accounts = owned.map(toView)
  // Each linked channel can start a run right from here, with the same cost preview as on its own pages.
  const runSetups = new Map((await Promise.all(owned.map(async (a) => [a.id, await runSetup(user.id, a)] as const))))
  const configured = !!youtubeConfig()
  const gifted = accounts.find((a) => a.id === gift)
  const balance = gifted || welcome ? (await creditBalance(sharedDb(), user.id)) / 1e6 : 0
  // With no channel yet, the home page offers a test run on today's trends.
  const [setup, lastTest] = await Promise.all([testSetup(user.id), lastTestRunId(user.id)])
  const first = user.name.split(' ')[0]
  // The newest shorts with a video, from test runs and every channel, to watch right here.
  const recent: RecentShort[] = [
    ...(await testLibrary(user.id)).map((i) => ({ i, href: `/test/shorts/${i.id}`, where: 'Test run' })),
    ...(await Promise.all(owned.map(async (a) => (await library(a)).map((i) => ({ i, href: `/accounts/${a.id}/shorts/${i.id}`, where: a.title }))))).flat(),
  ].filter(({ i }) => i.videoFile).sort((x, y) => y.i.createdAt.localeCompare(x.i.createdAt)).slice(0, 10)
    .map(({ i, href, where }) => ({ id: i.id, title: i.title || i.topicTitle, videoFile: i.videoFile!, href, where, durationS: i.durationS, date: new Date(i.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }))
  const connect = configured
    ? <a className="btn" href="/api/oauth/youtube/start">Connect YouTube</a>
    : <button className="btn" disabled>Connect YouTube</button>

  return (
    <main className="wrap">
      {yt_error && <Flash ok={false}>{yt_error}</Flash>}
      {gifted && <GiftDialog accountId={gifted.id} title={gifted.title} balance={balance} />}
      {welcome && !gifted && accounts.length === 0 && <GiftDialog balance={balance} basicShorts={Math.floor(balance / BASIC_SHORT_CREDITS)} canConnect={configured} />}
      {accounts.length === 0 && <Crumb>Get started</Crumb>}
      <div className="ph"><div>
        <h1>{accounts.length ? 'Your channels' : `Welcome${first ? `, ${first}` : ''}`}</h1>
        {accounts.length === 0 && <p>Try a test run on today’s trends, no channel needed. Link a channel when you want to post.</p>}
      </div>
        {accounts.length > 0 && (
          <div className="btns">
            <AddChannel configured={configured} />
          </div>)}
      </div>

      {accounts.length > 0 ? (
        <div className="chans">
          {accounts.map((a) => {
            const warn = a.status !== 'connected' ? (a.status === 'disconnected' ? 'Not connected' : 'Reconnect needed') : !profileReady(a.profile) ? 'Profile not set up' : null
            return (
              <div key={a.id} className="card chan">
                <Avatar src={a.info.thumbnail} name={a.title} size="lg" square />
                <div className="grow">
                  <Link href={`/accounts/${a.id}`} className="chan-name">{a.title}</Link>
                  <div className="small mute">{a.handle || platformName(a.platform)} · {fmt(a.info.subscribers)} subscribers · {fmt(a.info.videos)} videos</div>
                </div>
                {warn && <span className="pill dot warn">{warn}</span>}
                <span className="btns" style={{ flexWrap: 'nowrap' }}>
                  <Link className="btn secondary" href={`/accounts/${a.id}`}>Open</Link>
                  <RunSetup {...runSetups.get(a.id)!} label="Run flow" />
                </span>
              </div>)
          })}
        </div>
      ) : (
      <div className="grid g3t lane">
        {setup && (
          <div className="card">
            <h2 className="sec-t">Try a test run</h2>
            <p className="small mute">No channel needed. We make shorts from today’s top trends, and you watch and download them. {setup.perShort > 0 ? `About ${(3 * setup.perShort).toFixed(2)} credits for 3 shorts.` : 'Sample shorts, free.'}</p>
            <div className="btns">
              <RunSetup {...setup} label="Start a test run" openOnLoad={test === '1'} />
              {lastTest && <Link className="btn secondary" href="/test">See your test runs</Link>}
            </div>
          </div>)}
        <div className="card">
          <h2 className="sec-t"><span className="brand-tile yt sm"><YouTubeLogo size={18} /></span>YouTube</h2>
          <p className="small mute">The app reads your channel to fill in the profile, and uploads the shorts you choose.</p>
          <div className="btns">{connect}</div>
          {!configured && (
            <p className="small mute" style={{ marginTop: 12 }}>Google access is not set up: add the client ID and secret to <code>apps/web/.env.local</code> with redirect URI <code>{redirectUri()}</code>.</p>)}
        </div>
        <div className="card">
          <h2 className="sec-t"><span className="brand-tile ig sm"><InstagramLogo size={15} /></span>Instagram <span className="pill plain">Coming soon</span></h2>
          <p className="small mute">Posting Reels to a Creator or Business account is on the way.</p>
          <div className="btns"><button className="btn secondary" disabled>Connect Instagram</button></div>
        </div>
      </div>
      )}

      {setup && accounts.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <h2 className="sec-t" style={{ marginBottom: 12 }}>Try without a channel</h2>
          <div className="trial">
            <div className="grow"><b>Test run</b><div className="small mute">Shorts from today’s trends, separate from your channels. Nothing is posted. {setup.perShort > 0 ? `About ${(3 * setup.perShort).toFixed(2)} credits for 3 shorts.` : 'Sample shorts, free.'}</div></div>
            <span className="btns" style={{ flexWrap: 'nowrap' }}>
              {lastTest && <Link className="btn subtle" href="/test">See test runs</Link>}
              <RunSetup {...setup} label="Start a test run" quiet openOnLoad={test === '1'} />
            </span>
          </div>
        </section>)}

      {recent.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <div className="line" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <h2 className="sec-t" style={{ margin: 0 }}>Recent shorts</h2>
            {lastTest && accounts.length === 0 && <Link className="small" href="/test">See test runs</Link>}
          </div>
          <RecentShorts shorts={recent} />
        </section>)}
    </main>
  )
}
