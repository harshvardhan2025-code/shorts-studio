import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ownedAccount } from '@/lib/accounts'
import { library } from '@/lib/library'
import { syncPosts } from '@/lib/publish'
import { AutoRefresh } from '../../../_components/AutoRefresh'
import { Crumb } from '../../../_components/Crumb'
import { RunFilter } from '../../../_components/RunFilter'
import { ScheduleList } from '../../../_components/ScheduleList'
import { when, type LibItem } from '../../../_lib/types'

export const dynamic = 'force-dynamic'

const TABS = [['ready', 'Ready to schedule'], ['scheduled', 'Scheduled'], ['published', 'Published'], ['attention', 'Needs attention'], ['all', 'All']] as const
type Tab = (typeof TABS)[number][0]
const inTab = (i: LibItem, t: Tab) => t === 'all' || (t === 'attention' ? ['attention', 'failed', 'remaking'].includes(i.status) : i.status === t)

export default async function Shorts({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; run?: string }> }) {
  const { uid, account } = await ownedAccount((await params).id)
  if (!account) notFound()
  await syncPosts(uid, account.id)
  const items = await library(account)
  const q = await searchParams
  const asked = q.tab
  const run = /^\d+$/.test(q.run ?? '') ? q.run! : ''
  const runs = [...new Set(items.map((i) => i.runNumber).filter((n): n is number => !!n))].sort((x, y) => y - x)
  const tab: Tab = TABS.some(([k]) => k === asked) ? (asked as Tab) : 'ready'
  const inRun = (i: LibItem) => !run || String(i.runNumber) === run
  const shown = items.filter((i) => inTab(i, tab) && inRun(i))
  const base = `/accounts/${account.id}`

  return (
    <>
      {items.some((i) => i.status === 'remaking' || i.post?.status === 'uploading') && <AutoRefresh />}
      <Crumb>{account.title} · Shorts</Crumb>
      <div className="ph"><div><div className="eyebrow-u">All shorts</div><h1>Shorts</h1><p>Everything made for this channel, from every run, nothing lost when you run again. Pick shorts to schedule, and follow what is scheduled or published.</p></div></div>
      <nav className="tabs" aria-label="Filter shorts" style={{ marginBottom: 14 }}>
        {TABS.map(([k, label]) => (
          <Link key={k} className="tab" aria-current={tab === k ? 'page' : undefined} href={`${base}/shorts${k === 'ready' && !run ? '' : `?${new URLSearchParams({ ...(k === 'ready' ? {} : { tab: k }), ...(run ? { run } : {}) })}`}`}>
            {label}<span className="ct">{items.filter((i) => inTab(i, k) && inRun(i)).length}</span>
          </Link>))}
      </nav>
      {runs.length > 1 && <div style={{ marginBottom: 16 }}><RunFilter base={base} tab={tab} run={run} runs={runs} /></div>}

      {shown.length === 0 ? (
        <div className="empty">
          <h3>{items.length === 0 ? 'No shorts yet' : 'Nothing here'}</h3>
          <p>{items.length === 0 ? 'Shorts appear here after a run.' : 'No short is in this state right now.'}</p>
          {items.length === 0 && <Link className="btn" href={`${base}/runs`}>Go to Runs</Link>}
        </div>
      ) : tab === 'ready' ? (
        <ScheduleList accountId={account.id} items={shown} connected={account.status === 'connected'} selectable />
      ) : (
        <div className="card flat">
          {shown.map((i) => (
            <div key={i.id} className="srow">
              {i.videoFile && <video className="thumb" src={`/api/videos/${i.videoFile}#t=1`} preload="metadata" muted playsInline />}
              <div className="ti">
                <b>{i.title}</b>
                <div className="small mute">{i.runNumber ? `Run ${i.runNumber} · ` : ''}{i.durationS ? `${Math.round(i.durationS)}s · ` : ''}{i.aiGenerated ? 'AI disclosure on' : ''}</div>
                {(i.post?.error ?? i.error) && <div className="small" style={{ color: 'var(--bad)' }}>{i.post?.error ?? i.error}</div>}
              </div>
              <span className="st">{i.label}</span>
              <span className="dt">{i.post && ['scheduled', 'published'].includes(i.status) ? when(i.post.publishAt) : ''}</span>
              <Link className="btn secondary sm" href={`${base}/shorts/${i.id}`}>{i.status === 'scheduled' ? 'Open schedule' : i.videoFile ? 'Watch' : 'Open'}</Link>
            </div>))}
        </div>)}
    </>
  )
}
