'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AccountView, Library, Post } from '../../../_lib/types'

const pad = (n: number) => String(n).padStart(2, '0')
const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const STATUS: Record<Post['status'], { label: string; tone: string }> = {
  uploading: { label: 'Uploading…', tone: '' },
  scheduled: { label: 'Scheduled on YouTube (private)', tone: 'ok' },
  published: { label: 'Published', tone: 'ok' },
  failed: { label: 'Failed', tone: 'bad' },
  deleted_on_platform: { label: 'Deleted on YouTube', tone: 'warn' },
}

/** Suggested publish times: 18:00 local, spread by the account's posts-per-week, starting after anything already scheduled. */
function suggestSlots(count: number, perWeek: number | undefined, posts: Post[]): string[] {
  const stepDays = perWeek && perWeek > 0 ? Math.max(1, Math.round(7 / perWeek)) : 2
  const start = new Date(); start.setDate(start.getDate() + 1); start.setHours(18, 0, 0, 0)
  const last = posts.filter((p) => p.status !== 'failed' && p.status !== 'deleted_on_platform').map((p) => +new Date(p.publishAt)).sort((a, b) => b - a)[0]
  if (last && last >= +start) { start.setTime(last); start.setDate(start.getDate() + stepDays); start.setHours(18, 0, 0, 0) }
  return Array.from({ length: count }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i * stepDays); return toLocalInput(d) })
}

export default function SchedulePage() {
  const { id } = useParams<{ id: string }>()
  const [runFilter, setRunFilter] = useState<string | null>(null) // null until the URL has been read
  const [lib, setLib] = useState<Library | null>(null)
  const [acct, setAcct] = useState<AccountView | null>(null)
  const [posts, setPosts] = useState<Post[]>([])
  const [postsLoaded, setPostsLoaded] = useState(false)
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [times, setTimes] = useState<Record<string, string>>({})
  const [titles, setTitles] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { setRunFilter(new URLSearchParams(window.location.search).get('run') ?? '') }, [])

  const loadShorts = useCallback(async () => {
    if (runFilter === null) return
    const q = new URLSearchParams({ filter: 'unscheduled' }); if (runFilter) q.set('run', runFilter)
    const r = await fetch(`/api/accounts/${id}/shorts?${q}`, { cache: 'no-store' })
    if (r.ok) setLib(await r.json())
  }, [id, runFilter])

  const loadPosts = useCallback(async (sync = false) => {
    const r = await fetch(`/api/accounts/${id}/posts${sync ? '?sync=1' : ''}`, { cache: 'no-store' })
    if (r.ok) setPosts(((await r.json()) as { posts: Post[] }).posts)
    setPostsLoaded(true)
    void loadShorts() // a failed or deleted post frees its short again
  }, [id, loadShorts])

  useEffect(() => { void loadShorts() }, [loadShorts])
  useEffect(() => {
    void loadPosts(true)
    void (async () => {
      const d: { accounts: AccountView[] } = await (await fetch('/api/accounts', { cache: 'no-store' })).json()
      setAcct(d.accounts.find((x) => x.id === id) ?? null)
    })()
  }, [id, loadPosts])

  const uploading = posts.some((p) => p.status === 'uploading')
  useEffect(() => {
    if (!uploading) return
    const t = setInterval(() => void loadPosts(), 2500)
    return () => clearInterval(t)
  }, [uploading, loadPosts])

  const candidates = useMemo(() => (lib?.shorts ?? []).filter((s) => s.videoFile), [lib])
  const slots = useMemo(() => suggestSlots(candidates.length, acct?.profile.schedule.cadencePerWeek, posts), [candidates.length, acct, posts])
  const chosen = candidates.filter((s) => picked[s.id])
  const timeOf = (sid: string, i: number) => times[sid] ?? slots[i] ?? ''
  const reconnect = acct && acct.status !== 'connected'
  const runInfo = runFilter ? lib?.runs.find((r) => r.id === runFilter) : undefined
  const allSelected = candidates.length > 0 && chosen.length === candidates.length

  async function schedule() {
    setError(''); setBusy(true)
    const items = chosen.map((s) => ({ shortId: s.id, title: (titles[s.id] ?? s.title).trim() || undefined, publishAt: new Date(timeOf(s.id, candidates.indexOf(s))).toISOString() }))
    const res = await fetch(`/api/accounts/${id}/posts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) })
    const j = await res.json()
    setBusy(false)
    if (!res.ok) { setError(j.error ?? 'Could not schedule.'); return }
    setPicked({}); await loadPosts()
  }
  async function act(p: Post, kind: 'retry' | 'remove') {
    const res = await fetch(`/api/accounts/${id}/posts/${p.id}`, { method: kind === 'retry' ? 'POST' : 'DELETE' })
    if (!res.ok) setError(((await res.json()) as { error?: string }).error ?? 'That did not work.')
    await loadPosts()
  }

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">Step 5</div><h1>Schedule</h1>
          <p>The only manual step. Tick the shorts you want to post, check the time, and schedule. The video is uploaded to your YouTube channel now and YouTube publishes it at that time.</p></div>
      </div>

      <div className="banner warn"><span><b>Private for now.</b> Videos are uploaded as <b>private</b> with a publish time. Until Google approves this app they may stay private after that time, so check in YouTube Studio. You can edit, reschedule or delete the video there at any time.</span></div>
      {reconnect && <div className="banner bad"><span>This channel needs to be reconnected before you can schedule.</span><a className="btn sm yt" href="/api/oauth/youtube/start">Reconnect</a></div>}
      {error && <div className="banner bad"><span>{error}</span></div>}

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="row" style={{ marginBottom: 6 }}>
          <div className="sec-t" style={{ margin: 0 }}>Choose shorts to post</div>
          {candidates.length > 0 && (
            <span className="small mute" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              {chosen.length} of {candidates.length} selected
              <button className="btn sm secondary" onClick={() => setPicked(allSelected ? {} : Object.fromEntries(candidates.map((s) => [s.id, true])))}>{allSelected ? 'Clear' : 'Select all'}</button>
            </span>)}
        </div>
        <p className="small mute" style={{ margin: '0 0 12px' }}>
          {runFilter
            ? <>Showing unscheduled shorts from {runInfo ? <b>one run</b> : 'one run'}. <Link href={`/accounts/${id}/schedule`} onClick={() => setRunFilter('')}>Show unscheduled shorts from all runs</Link></>
            : <>Showing unscheduled shorts from <b>all runs</b>. Scheduled ones move to the list below. See everything in <Link href={`/accounts/${id}/shorts`}>All generated</Link>.</>}
        </p>
        {lib && candidates.length === 0 ? (
          <div className="empty" style={{ border: 0, padding: '18px 0 6px' }}>
            <h3>No unscheduled shorts{runFilter ? ' in this run' : ''}</h3>
            <p style={{ margin: 0 }}>Finished shorts that are not scheduled yet appear here.</p>
            <div style={{ display: 'flex', gap: 10 }}>
              {runFilter && <button className="btn secondary" onClick={() => { setRunFilter(''); window.history.replaceState(null, '', `/accounts/${id}/schedule`) }}>Show all runs</button>}
              <Link className="btn" href={`/accounts/${id}/pipeline`}>Go to pipeline</Link></div></div>
        ) : (
          <>
            <div className="plist">
              {candidates.map((s, i) => (
                <div key={s.id} className={'prow ' + (picked[s.id] ? 'on' : '')}>
                  <label className="pick"><input type="checkbox" checked={!!picked[s.id]} onChange={(e) => setPicked({ ...picked, [s.id]: e.target.checked })} /></label>
                  <video className="pvid" src={`/api/videos/${s.videoFile}#t=1`} controls preload="metadata" playsInline />
                  <div className="pmeta">
                    <label className="small mute">Title ({(titles[s.id] ?? s.title).length}/100)</label>
                    <input maxLength={100} value={titles[s.id] ?? s.title} onChange={(e) => setTitles({ ...titles, [s.id]: e.target.value })} />
                    <label className="small mute" style={{ marginTop: 10 }}>Publish at (your local time)</label>
                    <input type="datetime-local" value={timeOf(s.id, i)} onChange={(e) => setTimes({ ...times, [s.id]: e.target.value })} />
                    <div className="small mute" style={{ marginTop: 6 }}>{s.durationS ? `${s.durationS}s · ` : ''}{s.aiGenerated ? 'AI disclosure on' : ''}{s.sample ? ' · sample video' : ''}</div>
                  </div>
                </div>))}
            </div>
            <div className="row" style={{ marginTop: 16 }}>
              <span className="small mute">Suggested times follow your posts-per-week setting. Change any of them.</span>
              <button className="btn lg" disabled={busy || chosen.length === 0 || !!reconnect} onClick={schedule}>{busy && <span className="spin" />}{busy ? 'Scheduling…' : `Schedule ${chosen.length || ''} on YouTube`}</button>
            </div>
          </>)}
      </div>

      <div className="card flat">
        <div style={{ padding: '16px 18px 4px' }}><div className="sec-t" style={{ margin: 0 }}>Scheduled posts</div></div>
        {postsLoaded && posts.length === 0 ? <p className="small mute" style={{ padding: '4px 18px 18px', margin: 0 }}>Nothing scheduled yet.</p> : (
          <table>
            <thead><tr><th>Title</th><th style={{ width: 170 }}>Publish time</th><th style={{ width: 240 }}>Status</th><th style={{ width: 190 }} /></tr></thead>
            <tbody>{posts.map((p) => (
              <tr key={p.id}>
                <td>{p.title}{p.error && <div className="small" style={{ color: 'var(--bad)' }}>{p.error}</div>}</td>
                <td>{when(p.publishAt)}</td>
                <td><span className={'pill ' + STATUS[p.status].tone}>{p.status === 'uploading' && <span className="spin" style={{ width: 10, height: 10 }} />}{STATUS[p.status].label}</span></td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {p.platformVideoId && p.status !== 'deleted_on_platform' && <a className="btn sm secondary" target="_blank" rel="noreferrer" href={`https://studio.youtube.com/video/${p.platformVideoId}/edit`}>Open in Studio</a>}{' '}
                  {p.status === 'failed' && <button className="btn sm" onClick={() => void act(p, 'retry')}>Retry</button>}{' '}
                  {p.status !== 'uploading' && <button className="btn sm secondary" onClick={() => void act(p, 'remove')} title="Removes it from this list only. To delete the video, use YouTube Studio.">Remove from list</button>}
                </td>
              </tr>))}</tbody>
          </table>)}
        <p className="small mute" style={{ padding: '10px 18px 16px', margin: 0 }}>To delete a scheduled video, delete it in YouTube Studio. This list then shows "Deleted on YouTube". "Remove from list" does not touch YouTube.</p>
      </div>
    </>
  )
}
