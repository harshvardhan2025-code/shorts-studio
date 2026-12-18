import Link from 'next/link'
import { listUserPosts, sharedDb, userMetrics, type AccountWithProfile } from '@shorts/db'
import { day, fmt, plural } from '../_lib/types'

const DAY = 86400_000
const key = (d: Date) => d.toISOString().slice(0, 10)

/** Views and posts for all channels, or one. Views are read from YouTube while the app runs. */
export async function AnalyticsView({ userId, accounts, only, tab = 'overview' }: { userId: string; accounts: AccountWithProfile[]; only?: string; tab?: string }) {
  const shortsTab = tab === 'shorts'
  const here = only ? `/accounts/${only}/analytics` : '/analytics'
  const db = sharedDb()
  const [allPosts, readings] = await Promise.all([listUserPosts(db, userId), userMetrics(db, userId, new Date(0))])
  const posts = allPosts.filter((p) => p.status === 'published' && (!only || p.connectedAccountId === only))
  const byPost = new Map<string, typeof readings>()
  for (const r of readings) byPost.set(r.postId, [...(byPost.get(r.postId) ?? []), r])

  // A reading is a running total, so a day's views are the increase since the previous reading.
  const gained = new Map<string, number>()
  for (const p of posts) {
    let before = 0
    for (const r of [...(byPost.get(p.id) ?? [])].sort((a, b) => a.day.localeCompare(b.day))) {
      gained.set(r.day, (gained.get(r.day) ?? 0) + Math.max(0, r.views - before))
      before = r.views
    }
  }
  const now = Date.now()
  const lastDays = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => key(new Date(now - (to - 1 - i) * DAY)))
  const sum = (ds: string[]) => ds.reduce((a, d) => a + (gained.get(d) ?? 0), 0)
  const days = lastDays(0, 30)
  const total = sum(days)
  const earlier = sum(lastDays(30, 60))
  const posted = posts.filter((p) => now - p.publishAt.getTime() <= 30 * DAY).length
  const latest = (id: string) => byPost.get(id)?.reduce((a, r) => Math.max(a, r.views), 0)
  const best = [...posts].sort((a, b) => (latest(b.id) ?? 0) - (latest(a.id) ?? 0))[0]
  const max = Math.max(1, ...days.map((d) => gained.get(d) ?? 0))

  /** The first reading taken at least `n` days after it was posted. */
  const at = (p: (typeof posts)[number], n: number) => byPost.get(p.id)?.find((r) => r.day >= key(new Date(p.publishAt.getTime() + n * DAY)))?.views

  const byHour = new Map<number, number[]>()
  for (const p of posts) { const v = latest(p.id); if (v !== undefined) byHour.set(p.publishAt.getHours(), [...(byHour.get(p.publishAt.getHours()) ?? []), v]) }
  const hours = [...byHour].map(([h, v]) => [h, v.reduce((a, b) => a + b, 0) / v.length] as const).sort((a, b) => b[1] - a[1])
  const measured = [...byHour.values()].reduce((a, v) => a + v.length, 0)

  return (
    <>
      <div className="line pickrow" style={{ marginBottom: 14 }}>
        {accounts.length > 1 && (
          <nav className="tabs" aria-label="Channel" style={{ alignItems: 'center' }}>
            <span className="small mute" style={{ marginRight: 6 }}>Showing</span>
            <Link className="tab" href="/analytics" aria-current={only ? undefined : 'page'}>All channels</Link>
            {accounts.map((a) => <Link key={a.id} className="tab" href={`/accounts/${a.id}/analytics`} aria-current={only === a.id ? 'page' : undefined}>{a.title}</Link>)}
          </nav>)}
        <span className="grow" />
        <span className="small mute">Last 30 days</span>
      </div>
      <nav className="utabs" aria-label="Analytics view">
        <Link href={here} aria-current={shortsTab ? undefined : 'page'}>Overview</Link>
        <Link href={`${here}?tab=shorts`} aria-current={shortsTab ? 'page' : undefined}>Shorts</Link>
      </nav>

      {posts.length === 0 ? (
        <div className="empty"><h3>No numbers yet</h3><p>Numbers appear about a day after your first short is posted.</p>
          {accounts[0] && <Link className="btn" href={`/accounts/${only ?? accounts[0].id}/shorts`}>Go to shorts</Link>}</div>
      ) : (
        <>
          {!shortsTab && (<>
          <div className="grid g3t" style={{ marginBottom: 16 }}>
            <div className="tile">{earlier > 0 && <small className={total >= earlier ? 'delta up' : 'delta down'}>{total >= earlier ? '+' : '-'}{Math.round((Math.abs(total - earlier) / earlier) * 100)}% vs last period</small>}<b>{fmt(total)}</b><span>Views, 30 days</span></div>
            <div className="tile"><b>{posted}</b><span>Shorts posted</span></div>
            <div className="tile"><b>{best && latest(best.id) !== undefined ? best.title : 'No data'}</b><span>Best short{best && latest(best.id) !== undefined ? ` · ${fmt(latest(best.id))} views` : ''}</span></div>
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <h2 className="sec-t">Views per day</h2>
            <div className="chart" style={{ height: 208 }}>
              <div className="yref" style={{ bottom: 208 }}><span>{fmt(max)}</span></div>
              <div className="yref" style={{ bottom: 28 }}><span>0</span></div>
              <div className="bars" style={{ height: 180 }}>
                {days.map((d) => (
                  <div key={d} className="col" title={`${day(d)}: ${gained.get(d) ?? 0} views`} aria-label={`${day(d)}: ${gained.get(d) ?? 0} views`}>
                    <div className="stackbar" style={{ height: `${((gained.get(d) ?? 0) / max) * 100}%` }}><i className="gbar" style={{ flexGrow: 1 }} /></div>
                  </div>))}
              </div>
              <div className="xlabels">{days.map((d, i) => <span key={d}>{(29 - i) % 5 === 0 ? day(d) : ''}</span>)}</div>
            </div>
          </div>

          <p className="small mute" style={{ margin: 0 }}>{accounts.length > 1 && !only ? `Combined for ${accounts.map((a) => a.title).join(' and ')}. Switch to one channel above to see its details.` : ''}{only && measured >= 3 ? ` Best posting time: ${String(hours[0]![0]).padStart(2, '0')}:00.` : ''}</p>
          </>)}

          {shortsTab && (<>
          <h2 className="head" style={{ marginTop: 4 }}>Each short</h2>
          <div className="tblwrap"><table>
            <thead><tr><th>Short</th><th>Posted</th><th className="num">After 24 hours</th><th className="num">After 7 days</th><th className="num">Now</th><th>Watch time</th></tr></thead>
            <tbody>{[...posts].reverse().map((p) => (
              <tr key={p.id}>
                <td><b>{p.title}</b>{!only && <div className="tiny mute">{p.accountTitle}</div>}</td>
                <td>{day(p.publishAt.toISOString())}</td>
                <td className="num">{at(p, 1) ?? '—'}</td>
                <td className="num">{at(p, 7) ?? '—'}</td>
                <td className="num">{latest(p.id) ?? '—'}</td>
                <td className="small mute">Coming soon</td>
              </tr>))}</tbody>
          </table></div>
          <p className="small mute">{plural(posts.length, 'short')} posted in all. Topics that work best: coming soon.</p>
          </>)}
        </>)}
    </>
  )
}
