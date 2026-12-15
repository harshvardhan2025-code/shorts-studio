'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { Library, LibShort } from '../../../_lib/types'

type Filter = 'all' | 'unscheduled' | 'scheduled' | 'published' | 'attention'
const TABS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'unscheduled', label: 'Not scheduled' }, { key: 'scheduled', label: 'Scheduled' },
  { key: 'published', label: 'Published' }, { key: 'attention', label: 'Needs attention' },
]
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const day = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function status(s: LibShort): { label: string; tone: string } {
  if (s.state !== 'ready') return { label: s.state === 'needs_attention' ? 'Needs attention' : 'Failed', tone: s.state === 'needs_attention' ? 'warn' : 'bad' }
  if (!s.post) return { label: 'Not scheduled', tone: '' }
  if (s.post.status === 'published') return { label: 'Published', tone: 'ok' }
  if (s.post.status === 'uploading') return { label: 'Uploading…', tone: '' }
  return { label: `Scheduled · ${when(s.post.publishAt)}`, tone: 'ok' }
}

export default function AllGeneratedPage() {
  const { id } = useParams<{ id: string }>()
  const [filter, setFilter] = useState<Filter>('all')
  const [run, setRun] = useState('')
  const [lib, setLib] = useState<Library | null>(null)

  useEffect(() => {
    let live = true
    const q = new URLSearchParams({ filter }); if (run) q.set('run', run)
    void (async () => {
      const r = await fetch(`/api/accounts/${id}/shorts?${q}`, { cache: 'no-store' })
      if (live && r.ok) setLib(await r.json())
    })()
    return () => { live = false }
  }, [id, filter, run])

  const total = lib?.counts.all ?? 0

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">Step 4</div><h1>All generated</h1>
          <p>Every short made for this account, from every run. Nothing is lost when you run the pipeline again.</p></div>
        {lib && lib.counts.unscheduled > 0 && <Link className="btn" href={`/accounts/${id}/schedule`}>Schedule {lib.counts.unscheduled} unscheduled →</Link>}
      </div>

      <div className="row" style={{ marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div className="tabs">
          {TABS.map((t) => (
            <button key={t.key} className={'tab ' + (filter === t.key ? 'on' : '')} onClick={() => setFilter(t.key)}>
              {t.label}<span className="ct">{lib?.counts[t.key] ?? 0}</span></button>))}
        </div>
        {lib && lib.runs.length > 1 && (
          <select value={run} onChange={(e) => setRun(e.target.value)} style={{ width: 'auto', minWidth: 220 }} aria-label="Filter by run">
            <option value="">All runs</option>
            {lib.runs.map((r) => <option key={r.id} value={r.id}>{day(r.createdAt)} · {r.count} shorts{r.sample ? ' (sample)' : ''}</option>)}
          </select>)}
      </div>

      {lib && lib.shorts.length === 0 ? (
        <div className="empty">
          <h3>{total === 0 ? 'No shorts yet' : 'Nothing matches this filter'}</h3>
          <p style={{ margin: 0 }}>{total === 0 ? 'Shorts appear here after you run the pipeline.' : 'Try another filter or run.'}</p>
          {total === 0 && <Link className="btn" href={`/accounts/${id}/pipeline`}>Go to pipeline</Link>}
        </div>
      ) : (
        <div className="grid g3">
          {(lib?.shorts ?? []).map((s) => {
            const st = status(s)
            const issues = s.checks.filter((c) => c.level !== 'pass')
            return (
              <div className="card" key={s.id}>
                <div className="phone">
                  {s.videoFile
                    ? <video src={`/api/videos/${s.videoFile}#t=1`} controls playsInline preload="metadata" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', background: '#000' }} />
                    : <><div className="h">{s.hook || s.title}</div><div className="t">No video was made</div></>}
                </div>
                <div className="row" style={{ marginTop: 14, alignItems: 'flex-start' }}>
                  <b style={{ fontSize: 14 }}>{s.title}</b>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  <span className={'pill ' + st.tone}>{st.label}</span>
                  {s.sample && <span className="pill warn" title="Made by sample providers">Sample</span>}
                  {s.aiGenerated && <span className="pill ai">AI disclosed</span>}
                </div>
                <div className="small mute" style={{ marginTop: 6 }}>{s.durationS ? `${s.durationS}s · ` : ''}${s.costUsd.toFixed(2)} · made {day(s.createdAt)}</div>
                {s.error && <p className="small" style={{ color: 'var(--bad)' }}>{s.error}</p>}
                {issues.length > 0 && <div className="checks">{issues.map((c) => <span key={c.check} className={'pill ' + (c.level === 'fail' ? 'bad' : 'warn')} title={c.detail}>{c.check}</span>)}</div>}
                {s.state === 'ready' && !s.post && <div style={{ marginTop: 12 }}><Link className="btn sm" href={`/accounts/${id}/schedule?run=${s.runId}`}>Schedule →</Link></div>}
                {s.post?.platformVideoId && <div style={{ marginTop: 12 }}><a className="btn sm secondary" target="_blank" rel="noreferrer" href={`https://studio.youtube.com/video/${s.post.platformVideoId}/edit`}>Open in Studio</a></div>}
              </div>)
          })}
        </div>)}
    </>
  )
}
