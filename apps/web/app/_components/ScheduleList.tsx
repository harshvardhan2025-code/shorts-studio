'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Dialog, Spin, useAction } from './ui'
import { plural, when, type LibItem } from '../_lib/types'

const pad = (n: number) => String(n).padStart(2, '0')
export const toLocalInput = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` }

/** Ready shorts with a suggested time each, in one divided list. Schedule and Post now both stop at a confirm that says what will happen. */
export function ScheduleList({ accountId, items, connected, backHref, selectable = false }: {
  accountId: string; items: LibItem[]; connected: boolean; backHref?: string; selectable?: boolean
}) {
  const { busy, error, run } = useAction()
  const [times, setTimes] = useState<Record<string, string>>({})
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [editing, setEditing] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<LibItem[] | null>(null)
  const [now, setNow] = useState<LibItem | null>(null)

  const ready = items.filter((i) => i.status === 'ready' && i.videoFile)
  // On the Shorts page nothing is chosen until you choose it; inside a run, every ready short is included.
  const chosen = selectable ? ready.filter((i) => picked[i.id]) : ready
  const timeOf = (i: LibItem) => times[i.id] ?? (i.suggested ? toLocalInput(i.suggested) : '')
  const url = `/api/accounts/${accountId}/posts`

  async function schedule() {
    const r = await run('POST', url, { items: confirm!.map((i) => ({ shortId: i.id, publishAt: new Date(timeOf(i)).toISOString() })) })
    if (r.ok) setConfirm(null)
  }
  async function postNow() {
    const r = await run('POST', url, { now: true, items: [{ shortId: now!.id }] })
    if (r.ok) setNow(null)
  }

  return (
    <>
      {error && !now && <div className="banner bad">{error}</div>}
      {selectable && ready.length > 1 && (
        <div className="line" style={{ marginBottom: 12 }}>
          <span className="grow small mute">{chosen.length} of {ready.length} selected</span>
          <button type="button" className="btn secondary sm" onClick={() => setPicked(chosen.length === ready.length ? {} : Object.fromEntries(ready.map((i) => [i.id, true])))}>{chosen.length === ready.length ? 'Clear selection' : 'Select all'}</button>
        </div>)}
      {!selectable ? (
        <div className="stack" style={{ gap: 10 }}>
          {items.map((i, n) => {
            const can = i.status === 'ready' && !!i.videoFile
            return (
              <div key={i.id} className="card line crow">
                <div className="grow">
                  <Link href={`/accounts/${accountId}/shorts/${i.id}`} style={{ color: 'var(--ink)' }}><b>Short {n + 1} · {i.title}</b></Link>
                  <div className="tiny mute">{can ? 'Passed checks' : `${i.label}${i.error ? `: ${i.error}` : ''}`}</div>
                </div>
                <span className="small mute dest">{can ? 'YouTube' : 'Not set'}</span>
                {can ? (
                  editing === i.id
                    ? <input className="dt-in" type="datetime-local" autoFocus value={timeOf(i)} aria-label={`Publish time for ${i.title}`} onChange={(e) => setTimes({ ...times, [i.id]: e.target.value })} onBlur={() => setEditing(null)} />
                    : <button type="button" className="dfield" onClick={() => setEditing(i.id)} title="Change the time">{timeOf(i) ? when(new Date(timeOf(i)).toISOString()) : 'Pick a time'}</button>
                ) : <span className="dfield off">{i.post && i.status === 'scheduled' ? when(i.post.publishAt) : i.status === 'published' ? 'Posted' : 'Not scheduled'}</span>}
              </div>)
          })}
        </div>
      ) : (
      <div className="card flat">
        {items.map((i) => {
          const can = i.status === 'ready' && !!i.videoFile
          return (
            <div key={i.id} className="srow">
              {selectable && (can
                ? <input type="checkbox" checked={!!picked[i.id]} onChange={(e) => setPicked({ ...picked, [i.id]: e.target.checked })} aria-label={`Include ${i.title}`} />
                : <span style={{ width: 18 }} />)}
              {i.videoFile && <video className="thumb" src={`/api/videos/${i.videoFile}#t=1`} preload="metadata" muted playsInline />}
              <div className="ti">
                <b>{i.title}</b>
                <div className="small mute">{i.runNumber ? `Run ${i.runNumber} · ` : ''}{i.durationS ? `${Math.round(i.durationS)}s · ` : ''}{i.aiGenerated ? 'AI disclosure on · ' : ''}YouTube<span className="mute"> · Instagram coming soon</span></div>
                {(i.post?.error ?? i.error) && <div className="small" style={{ color: 'var(--bad)' }}>{i.post?.error ?? i.error}</div>}
              </div>
              <span className="st">{i.label}</span>
              {can ? (
                editing === i.id
                  ? <input className="dt-in" type="datetime-local" autoFocus value={timeOf(i)} aria-label={`Publish time for ${i.title}`} onChange={(e) => setTimes({ ...times, [i.id]: e.target.value })} onBlur={() => setEditing(null)} />
                  : <button type="button" className="dt" onClick={() => setEditing(i.id)} title="Change the time">{timeOf(i) ? when(new Date(timeOf(i)).toISOString()) : 'Pick a time'}</button>
              ) : <span className="dt">{i.post && i.status === 'scheduled' ? when(i.post.publishAt) : i.status === 'published' ? 'Posted' : 'Not scheduled'}</span>}
              <div className="btns">
                <Link className="btn secondary sm" href={`/accounts/${accountId}/shorts/${i.id}`}>{i.videoFile ? 'Watch' : 'Open'}</Link>
                {can && <button type="button" className="btn secondary sm" disabled={!connected} onClick={() => setNow(i)}>Post now</button>}
                {can && <button type="button" className="btn soft sm" disabled={!connected || !timeOf(i)} onClick={() => setConfirm([i])}>Schedule</button>}
              </div>
            </div>)
        })}
      </div>
      )}

      {ready.length > 0 && (confirm ? (
        <div className="banner" style={{ marginTop: 16 }} role="alert">
          <span>{plural(confirm.length, 'short')} will be posted publicly at the time{confirm.length === 1 ? '' : 's'} shown. You can cancel until 10 minutes before it goes out. Keep the app running at that time.</span>
          <span className="btns">
            <button type="button" className="btn secondary" onClick={() => setConfirm(null)}>Go back</button>
            <button type="button" className="btn" disabled={busy} onClick={() => void schedule()}><Spin on={busy} />Yes, schedule {plural(confirm.length, 'short')}</button>
          </span>
        </div>
      ) : (
        <div className="row" style={{ marginTop: 16 }}>
          <span className="small mute">{selectable ? '' : `${chosen.length} of ${items.length} shorts ready to schedule`}</span>
          <span className="btns">
            {backHref && <Link className="btn secondary" href={backHref}>Back to shorts</Link>}
            {(!selectable || chosen.length > 0) && <button type="button" className="btn" disabled={!connected || chosen.length === 0 || chosen.some((i) => !timeOf(i))} onClick={() => setConfirm(chosen)}>Schedule {plural(chosen.length, 'short')}</button>}
          </span>
        </div>))}

      <Dialog open={!!now} onClose={() => setNow(null)} title="Post this short now?">
        {now && <PostNowBody item={now} busy={busy} error={error} onYes={() => void postNow()} onNo={() => setNow(null)} />}
      </Dialog>
    </>
  )
}

export function PostNowBody({ item, busy, error, onYes, onNo }: { item: LibItem; busy: boolean; error: string; onYes: () => void; onNo: () => void }) {
  return (
    <>
      <p>It goes public right away on YouTube. Once posted, it can only be deleted on YouTube itself.</p>
      <dl className="kv sub">
        <dt>Short</dt><dd>{item.title}</dd>
        <dt>Platform</dt><dd>YouTube</dd>
        {item.post?.status === 'queued' && <><dt>Frees</dt><dd>{when(item.post.publishAt)}</dd></>}
      </dl>
      {error && <div className="banner bad">{error}</div>}
      <div className="btns">
        <button type="button" className="btn secondary" onClick={onNo}>{item.post ? 'Keep the schedule' : 'Not now'}</button>
        <button type="button" className="btn" disabled={busy} onClick={onYes}><Spin on={busy} />Yes, post now</button>
      </div>
    </>
  )
}
