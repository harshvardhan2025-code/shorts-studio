'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { WhenPicker } from '../../../_components/WhenPicker'
import type { AccountView, Library, LibShort, Post } from '../../../_lib/types'

type Tab = 'ready' | 'scheduled' | 'published' | 'attention' | 'all'
const TABS: { key: Tab; label: string }[] = [
  { key: 'ready', label: 'Ready to schedule' }, { key: 'scheduled', label: 'Scheduled' }, { key: 'published', label: 'Published' },
  { key: 'attention', label: 'Needs attention' }, { key: 'all', label: 'All' },
]
const SHORT_FILTER: Record<Tab, string> = { ready: 'unscheduled', scheduled: 'all', published: 'all', attention: 'attention', all: 'all' }

const pad = (n: number) => String(n).padStart(2, '0')
const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const made = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const POST_STATUS: Record<Post['status'], { label: string; tone: string }> = {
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

function shortStatus(s: LibShort): { label: string; tone: string } {
  if (s.state !== 'ready') return { label: s.state === 'needs_attention' ? 'Needs attention' : 'Failed', tone: s.state === 'needs_attention' ? 'warn' : 'bad' }
  if (!s.post) return { label: 'Ready to schedule', tone: '' }
  if (s.post.status === 'published') return { label: 'Published', tone: 'ok' }
  if (s.post.status === 'uploading') return { label: 'Uploading…', tone: '' }
  return { label: `Scheduled · ${when(s.post.publishAt)}`, tone: 'ok' }
}

export default function ShortsPage() {
  const { id } = useParams<{ id: string }>()
  const [tab, setTab] = useState<Tab | null>(null) // null until the URL has been read
  const [run, setRun] = useState('')
  const [lib, setLib] = useState<Library | null>(null)
  const [acct, setAcct] = useState<AccountView | null>(null)
  const [posts, setPosts] = useState<Post[]>([])
  const [postsLoaded, setPostsLoaded] = useState(false)
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [times, setTimes] = useState<Record<string, string>>({})
  const [titles, setTitles] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const t = q.get('tab') as Tab | null
    setRun(q.get('run') ?? '')
    setTab(t && TABS.some((x) => x.key === t) ? t : 'ready')
  }, [])
  const go = (t: Tab, r = run) => {
    setTab(t); setRun(r); setPicked({})
    const q = new URLSearchParams(); if (t !== 'ready') q.set('tab', t); if (r) q.set('run', r)
    window.history.replaceState(null, '', `/accounts/${id}/shorts${q.size ? `?${q}` : ''}`)
  }

  const loadShorts = useCallback(async () => {
    if (!tab) return
    const q = new URLSearchParams({ filter: SHORT_FILTER[tab] }); if (run && (tab === 'ready' || tab === 'attention' || tab === 'all')) q.set('run', run)
    const r = await fetch(`/api/accounts/${id}/shorts?${q}`, { cache: 'no-store' })
    if (r.ok) setLib(await r.json())
  }, [id, tab, run])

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

  const counts = {
    ready: lib?.counts.unscheduled ?? 0,
    scheduled: posts.filter((p) => p.status !== 'published').length,
    published: posts.filter((p) => p.status === 'published').length,
    attention: lib?.counts.attention ?? 0,
    all: lib?.counts.all ?? 0,
  }
  const candidates = useMemo(() => (tab === 'ready' ? (lib?.shorts ?? []).filter((s) => s.videoFile) : []), [lib, tab])
  const slots = useMemo(() => suggestSlots(candidates.length, acct?.profile.schedule.cadencePerWeek, posts), [candidates.length, acct, posts])
  const chosen = candidates.filter((s) => picked[s.id])
  const timeOf = (sid: string, i: number) => times[sid] ?? slots[i] ?? ''
  const reconnect = acct && acct.status !== 'connected'
  const allSelected = candidates.length > 0 && chosen.length === candidates.length
  const showRun = !!lib && lib.runs.length > 1 && (tab === 'ready' || tab === 'attention' || tab === 'all')

  async function schedule() {
    setError(''); setBusy(true)
    const items = chosen.map((s) => ({ shortId: s.id, title: (titles[s.id] ?? s.title).trim() || undefined, publishAt: new Date(timeOf(s.id, candidates.indexOf(s))).toISOString() }))
    const res = await fetch(`/api/accounts/${id}/posts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) })
    const j = await res.json()
    setBusy(false)
    if (!res.ok) { setError(j.error ?? 'Could not schedule.'); return }
    setPicked({}); await loadPosts(); go('scheduled', '')
  }
  async function act(p: Post, kind: 'retry' | 'remove') {
    const res = await fetch(`/api/accounts/${id}/posts/${p.id}`, { method: kind === 'retry' ? 'POST' : 'DELETE' })
    if (!res.ok) setError(((await res.json()) as { error?: string }).error ?? 'That did not work.')
    await loadPosts()
  }

  async function remove(list: LibShort[]) {
    const onYouTube = list.filter((s) => s.post).length
    const what = list.length === 1 ? `"${list[0]!.title}"` : `${list.length} shorts`
    const note = onYouTube ? ' The video already on YouTube stays there and a scheduled one will still publish. Delete it in YouTube Studio.' : ''
    if (!window.confirm(`Delete ${what}? This cannot be undone.${note}`)) return
    setError(''); setBusy(true)
    let failed = ''
    for (const s of list) {
      const res = await fetch(`/api/accounts/${id}/shorts/${s.id}`, { method: 'DELETE' })
      if (!res.ok) failed = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Could not delete.'
    }
    setBusy(false); setPicked({}); setError(failed); await loadPosts()
  }

  const deletable = tab === 'attention' || tab === 'all' ? (lib?.shorts ?? []).filter((s) => s.post?.status !== 'uploading') : []
  const marked = deletable.filter((s) => picked[s.id])
  const allMarked = deletable.length > 0 && marked.length === deletable.length

  const postRows = posts.filter((p) => (tab === 'published' ? p.status === 'published' : p.status !== 'published'))

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">Step 3</div><h1>Shorts</h1>
          <p>Everything made for this account, from every run, nothing lost when you run again. Pick shorts to schedule, and follow what is scheduled or published.</p></div>
      </div>

      {reconnect && <div className="banner bad"><span>This channel needs to be reconnected before you can schedule.</span><a className="btn sm yt" href="/api/oauth/youtube/start">Reconnect</a></div>}
      {error && <div className="banner bad"><span>{error}</span></div>}

      <div className="row" style={{ marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div className="tabs">
          {TABS.map((t) => (
            <button key={t.key} className={'tab ' + (tab === t.key ? 'on' : '')} onClick={() => go(t.key)}>{t.label}<span className="ct">{counts[t.key]}</span></button>))}
        </div>
        {showRun && (
          <select value={run} onChange={(e) => go(tab!, e.target.value)} style={{ width: 'auto', minWidth: 220 }} aria-label="Filter by run">
            <option value="">All runs</option>
            {lib!.runs.map((r) => <option key={r.id} value={r.id}>{made(r.createdAt)} · {r.count} shorts{r.sample ? ' (sample)' : ''}</option>)}
          </select>)}
      </div>

      {/* Ready to schedule: pick, check the time, schedule */}
      {tab === 'ready' && (
        <div>
          <div className="banner warn" style={{ marginBottom: 14 }}><span><b>Private for now.</b> Videos are uploaded as <b>private</b> with a publish time, and YouTube publishes them then. Until Google approves this app they may stay private, so check in YouTube Studio. You can edit, reschedule or delete a video there at any time.</span></div>
          {lib && candidates.length === 0 ? (
            <div className="empty" style={{ border: 0, padding: '18px 0 6px' }}>
              <h3>Nothing ready to schedule{run ? ' in this run' : ''}</h3>
              <p style={{ margin: 0 }}>Finished shorts that are not scheduled yet appear here.</p>
              <div style={{ display: 'flex', gap: 10 }}>
                {run && <button className="btn secondary" onClick={() => go('ready', '')}>Show all runs</button>}
                <Link className="btn" href={`/accounts/${id}/pipeline`}>Go to pipeline</Link></div></div>
          ) : (
            <>
              <div className="row" style={{ marginBottom: 12 }}>
                <span className="small mute">{chosen.length} of {candidates.length} selected</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  {chosen.length > 0 && <button className="btn sm secondary" style={{ color: 'var(--bad)' }} disabled={busy} onClick={() => void remove(chosen)}>Delete {chosen.length}</button>}
                  <button className="btn sm secondary" onClick={() => setPicked(allSelected ? {} : Object.fromEntries(candidates.map((s) => [s.id, true])))}>{allSelected ? 'Clear' : 'Select all'}</button>
                </div>
              </div>
              <div className="plist">
                {candidates.map((s, i) => (
                  <div key={s.id} className={'prow ' + (picked[s.id] ? 'on' : '')}>
                    <label className="pick"><input type="checkbox" checked={!!picked[s.id]} onChange={(e) => setPicked({ ...picked, [s.id]: e.target.checked })} /></label>
                    <video className="pvid" src={`/api/videos/${s.videoFile}#t=1`} controls preload="metadata" playsInline />
                    <div className="pmeta">
                      <label className="small mute">Title ({(titles[s.id] ?? s.title).length}/100)</label>
                      <input maxLength={100} value={titles[s.id] ?? s.title} onChange={(e) => setTitles({ ...titles, [s.id]: e.target.value })} />
                      <div style={{ marginTop: 12 }}><WhenPicker value={timeOf(s.id, i)} min={toLocalInput(new Date())} onChange={(v) => setTimes({ ...times, [s.id]: v })} /></div>
                      <div className="small mute" style={{ marginTop: 6 }}>{s.durationS ? `${s.durationS}s · ` : ''}{s.aiGenerated ? 'AI disclosure on' : ''}{s.sample ? ' · sample video' : ''}</div>
                    </div>
                  </div>))}
              </div>
              <div className="row" style={{ marginTop: 16 }}>
                <span className="small mute">Suggested times follow your posts-per-week setting. Change any of them.</span>
                <button className="btn lg" disabled={busy || chosen.length === 0 || !!reconnect} onClick={schedule}>{busy && <span className="spin" />}{busy ? 'Scheduling…' : `Schedule ${chosen.length || ''} on YouTube`}</button>
              </div>
            </>)}
        </div>)}

      {/* Scheduled / Published: what has been sent to YouTube */}
      {(tab === 'scheduled' || tab === 'published') && (
        <div className="card flat">
          {postsLoaded && postRows.length === 0 ? (
            <div className="empty" style={{ border: 0 }}><h3>{tab === 'published' ? 'Nothing published yet' : 'Nothing scheduled'}</h3>
              <p style={{ margin: 0 }}>{tab === 'published' ? 'Shorts show here once YouTube has made them public.' : 'Shorts you schedule show here, with their status.'}</p>
              {tab === 'scheduled' && <button className="btn" onClick={() => go('ready')}>Go to ready shorts</button>}</div>
          ) : (
            <table>
              <thead><tr><th>Title</th><th style={{ width: 170 }}>Publish time</th><th style={{ width: 240 }}>Status</th><th style={{ width: 200 }} /></tr></thead>
              <tbody>{postRows.map((p) => (
                <tr key={p.id}>
                  <td>{p.title}{p.error && <div className="small" style={{ color: 'var(--bad)' }}>{p.error}</div>}</td>
                  <td>{when(p.publishAt)}</td>
                  <td><span className={'pill ' + POST_STATUS[p.status].tone}>{p.status === 'uploading' && <span className="spin" style={{ width: 10, height: 10 }} />}{POST_STATUS[p.status].label}</span></td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {p.platformVideoId && p.status !== 'deleted_on_platform' && <a className="btn sm secondary" target="_blank" rel="noreferrer" href={`https://studio.youtube.com/video/${p.platformVideoId}/edit`}>Open in Studio</a>}{' '}
                    {p.status === 'failed' && <button className="btn sm" onClick={() => void act(p, 'retry')}>Retry</button>}{' '}
                    {p.status !== 'uploading' && p.status !== 'scheduled' && p.status !== 'published' && <button className="btn sm secondary" onClick={() => void act(p, 'remove')} title="Removes it from this list only. To delete the video, use YouTube Studio.">Remove from list</button>}
                  </td>
                </tr>))}</tbody>
            </table>)}
          {tab === 'scheduled' && postRows.length > 0 && <p className="small mute" style={{ padding: '10px 18px 16px', margin: 0 }}>To cancel or delete a scheduled video, delete it in YouTube Studio. This list then shows "Deleted on YouTube" and the short goes back to Ready to schedule.</p>}
        </div>)}

      {/* Needs attention / All: the library */}
      {(tab === 'attention' || tab === 'all') && (
        lib && lib.shorts.length === 0 ? (
          <div className="empty"><h3>{counts.all === 0 ? 'No shorts yet' : tab === 'attention' ? 'Nothing needs attention' : 'Nothing in this run'}</h3>
            <p style={{ margin: 0 }}>{counts.all === 0 ? 'Shorts appear here after you run the pipeline.' : 'Shorts that fail the quality checks twice show up here.'}</p>
            {counts.all === 0 && <Link className="btn" href={`/accounts/${id}/pipeline`}>Go to pipeline</Link>}</div>
        ) : (
          <>
          {deletable.length > 0 && (
            <div className="row" style={{ marginBottom: 12 }}>
              <span className="small mute">{marked.length} of {deletable.length} selected</span>
              <div style={{ display: 'flex', gap: 8 }}>
                {marked.length > 0 && <button className="btn sm secondary" style={{ color: 'var(--bad)' }} disabled={busy} onClick={() => void remove(marked)}>Delete {marked.length}</button>}
                <button className="btn sm secondary" onClick={() => setPicked(allMarked ? {} : Object.fromEntries(deletable.map((s) => [s.id, true])))}>{allMarked ? 'Clear' : 'Select all'}</button>
              </div>
            </div>)}
          <div className="grid g3">
            {(lib?.shorts ?? []).map((s) => {
              const st = shortStatus(s)
              const issues = s.checks.filter((c) => c.level !== 'pass')
              return (
                <div className="card" key={s.id}>
                  <div className="phone">
                    {s.videoFile
                      ? <video src={`/api/videos/${s.videoFile}#t=1`} controls playsInline preload="metadata" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', background: '#000' }} />
                      : <><div className="h">{s.hook || s.title}</div><div className="t">No video was made</div></>}
                  </div>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 14 }}>
                    {s.post?.status !== 'uploading' && <input type="checkbox" style={{ width: 'auto', flex: 'none', marginTop: 3 }} checked={!!picked[s.id]} onChange={(e) => setPicked({ ...picked, [s.id]: e.target.checked })} />}
                    <b style={{ fontSize: 14 }}>{s.title}</b>
                  </label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                    <span className={'pill ' + st.tone}>{st.label}</span>
                    {s.sample && <span className="pill warn" title="Made by sample providers">Sample</span>}
                    {s.aiGenerated && <span className="pill ai">AI disclosed</span>}
                  </div>
                  <div className="small mute" style={{ marginTop: 6 }}>{s.durationS ? `${s.durationS}s · ` : ''}${s.costUsd.toFixed(2)} · made {made(s.createdAt)}</div>
                  {s.error && <p className="small" style={{ color: 'var(--bad)' }}>{s.error}</p>}
                  {issues.length > 0 && <div className="checks">{issues.map((c) => <span key={c.check} className={'pill ' + (c.level === 'fail' ? 'bad' : 'warn')} title={c.detail}>{c.check}</span>)}</div>}
                  <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {s.state === 'ready' && !s.post && <button className="btn sm" onClick={() => go('ready', s.runId)}>Schedule →</button>}
                    {s.post?.platformVideoId && <a className="btn sm secondary" target="_blank" rel="noreferrer" href={`https://studio.youtube.com/video/${s.post.platformVideoId}/edit`}>Open in Studio</a>}
                    {s.post?.status !== 'uploading' && <button className="btn sm secondary" style={{ color: 'var(--bad)' }} disabled={busy} onClick={() => void remove([s])}>Delete</button>}
                  </div>
                </div>)
            })}
          </div>
          </>))}
    </>
  )
}
