import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ownedAccount, toView } from '@/lib/accounts'
import { library } from '@/lib/library'
import { runView } from '@/lib/runs'
import { runSetup } from '@/lib/setup'
import { AccountActions } from '../../_components/AccountActions'
import { RunSetup } from '../../_components/RunSetup'
import { AutoRefresh } from '../../_components/AutoRefresh'
import { Crumb } from '../../_components/Crumb'
import { Tracker } from '../../_components/Tracker'
import { fmt, platformName, plural, profileReady, when } from '../../_lib/types'

export const dynamic = 'force-dynamic'

export default async function Overview({ params }: { params: Promise<{ id: string }> }) {
  const { uid, account } = await ownedAccount((await params).id)
  if (!account) notFound()
  const a = toView(account)
  const base = `/accounts/${a.id}`
  const [items, setup] = await Promise.all([library(account), runSetup(uid, account)])
  const running = setup.runningId ? await runView(account.id, setup.runningId) : undefined
  const ready = profileReady(a.profile)
  const readyCount = items.filter((i) => i.status === 'ready').length

  const steps = [
    { done: a.status === 'connected', t: `${platformName(a.platform)} connected` },
    { done: ready, t: 'Set up the channel profile' },
    { done: items.length > 0, t: 'Run the flow to make your first shorts' },
  ]

  return (
    <>
      {running && <AutoRefresh />}
      <Crumb>{a.title} · {platformName(a.platform)}</Crumb>
      <div className="ph"><div><h1>Overview</h1></div></div>

      {running && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="line" style={{ marginBottom: 14 }}>
            <div className="grow"><b>Run in progress · Run {running.number}</b>
              <div className="small mute">Making {plural(running.planned, 'short')} · started {when(running.startedAt)} · about {running.minutesLeft} min left</div></div>
            <Link className="btn" href={`${base}/runs/${running.id}`}>Open run</Link>
          </div>
          <Tracker view={running} />
        </div>)}

      <div className="grid g3" style={{ marginBottom: 20 }}>
        <div className="tile"><b>{fmt(a.info.subscribers)}</b><span>Subscribers</span></div>
        <div className="tile"><b>{readyCount}</b><span>Shorts ready</span></div>
        <div className="tile"><b>{ready ? 'Ready' : 'Set up needed'}</b><span>Profile</span></div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr' }}>
        <div className="card">
          <h2 className="sec-t">Next steps</h2>
          <ul className="steps">
            {steps.map((s) => (
              <li key={s.t} className={s.done ? 'done' : ''}>
                <span className="ck" aria-hidden="true">{s.done && <svg width="10" height="10" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>}</span>
                <span>{s.t}<span className="sr">{s.done ? ', done' : ', to do'}</span></span>
              </li>))}
          </ul>
        </div>
      </div>

      <div className="btns" style={{ margin: '18px 0 24px' }}>
        {!ready && <Link className="btn" href={`${base}/profile`}>Set up profile</Link>}
        <RunSetup {...setup} quiet={!ready} />
      </div>

      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card">
          <h2 className="sec-t">Channel</h2>
          <dl className="kv">
            <dt>Videos</dt><dd>{fmt(a.info.videos)}</dd>
            <dt>Lifetime views</dt><dd>{fmt(a.info.views)}</dd>
            <dt>Niche</dt><dd>{a.profile.niche || 'Not set'}</dd>
            <dt>Language</dt><dd>{a.profile.language === 'hi' ? 'Hindi' : 'English'}</dd>
          </dl>
          {a.status === 'connected' && <a className="btn secondary sm" href={`/api/accounts/${a.id}/report`} download style={{ marginTop: 14 }}>Download channel report (PDF)</a>}
        </div>
        <div className="card">
          <h2 className="sec-t">Channel connection</h2>
          <AccountActions id={a.id} title={a.title} platform={a.platform} status={a.status} />
        </div>
      </div>
    </>
  )
}
