import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ownedAccount, toView } from '@/lib/accounts'
import { listRuns } from '@/lib/store'
import { AccountActions } from '../../_components/AccountActions'
import { fmt, platformName, profileReady } from '../../_lib/types'

export const dynamic = 'force-dynamic'

export default async function Overview({ params }: { params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await params).id)
  if (!account) notFound()
  const a = toView(account)
  const lastRun = listRuns(a.id)[0]
  const ready = profileReady(a.profile)
  const base = `/accounts/${a.id}`
  const yt = a.platform === 'youtube'

  const checklist = [
    { done: a.status === 'connected', t: `${platformName(a.platform)} connected`, d: a.handle ?? a.title },
    { done: ready, t: 'Complete the profile', d: 'Name and niche are required. Audience, tone and keywords help the writing.', href: `${base}/profile` },
    { done: !!lastRun, t: 'Run the pipeline', d: 'Finds topics and produces shorts for this account.', href: `${base}/pipeline` },
    { done: false, t: 'Schedule shorts', d: 'Pick which finished shorts to post, and when.', href: `${base}/schedule` },
  ]

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">Overview</div><h1>{a.title}</h1><p>{yt ? 'YouTube channel' : 'Instagram account'} {a.handle ? `· ${a.handle}` : ''} · linked {new Date(a.linkedAt).toLocaleDateString()}</p></div>
        {yt && a.status === 'connected' && <a className="btn secondary" href={`/api/accounts/${a.id}/report`} download>Download channel report (PDF)</a>}
      </div>

      <div className="grid g4" style={{ marginBottom: 20 }}>
        <div className="tile"><b>{fmt(a.info.subscribers)}</b><span>subscribers</span></div>
        <div className="tile"><b>{fmt(a.info.videos)}</b><span>videos</span></div>
        <div className="tile"><b>{fmt(a.info.views)}</b><span>lifetime views</span></div>
        <div className="tile"><b>{lastRun ? lastRun.result.shorts.filter((s) => s.state === 'ready').length : 0}</b><span>shorts ready (last run)</span></div>
      </div>

      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="sec-t">Next steps</div>
          <ul className="steps">
            {checklist.map((c, i) => (
              <li key={c.t} className={c.done ? 'done' : ''}>
                <span className="b">{c.done ? '✓' : i + 1}</span>
                <div><span className="t"><b>{c.t}</b></span><div className="small mute">{c.d}</div>
                  {!c.done && c.href && <Link className="small" href={c.href}>Go →</Link>}</div>
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <div className="sec-t">Profile summary</div>
          {ready ? (
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: '90px 1fr', gap: '8px 12px', fontSize: 14 }}>
              <dt className="mute">Niche</dt><dd style={{ margin: 0 }}>{a.profile.niche}</dd>
              <dt className="mute">Audience</dt><dd style={{ margin: 0 }}>{a.profile.audience || <span className="mute">Not set</span>}</dd>
              <dt className="mute">Language</dt><dd style={{ margin: 0 }}>{a.profile.language === 'hi' ? 'Hindi' : 'English'}</dd>
              <dt className="mute">Tone</dt><dd style={{ margin: 0 }}>{a.profile.tone || <span className="mute">Friendly (default)</span>}</dd>
            </dl>
          ) : <p className="mute small" style={{ margin: 0 }}>Nothing filled in yet. <Link href={`${base}/profile`}>Complete the profile →</Link></p>}
        </div>
      </div>

      <div className="card" style={{ marginTop: 20 }}>
        <div className="sec-t">Account settings</div>
        <AccountActions id={a.id} title={a.title} platform={a.platform} status={a.status} />
      </div>
    </>
  )
}
