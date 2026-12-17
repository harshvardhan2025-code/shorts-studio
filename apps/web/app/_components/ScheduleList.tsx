'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Dialog, Spin, useAction } from './ui'
import { plural, when, type LibItem } from '../_lib/types'

const pad = (n: number) => String(n).padStart(2, '0')
export const toLocalInput = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` }

/** Ready shorts with a suggested time each. Schedule and Post now both stop at a confirm that says what will happen. */
export function ScheduleList({ accountId, items, connected, backHref, selectable = false }: {
  accountId: string; items: LibItem[]; connected: boolean; backHref?: string; selectable?: boolean
}) {
  const { busy, error, run } = useAction()
  const [times, setTimes] = useState<Record<string, string>>({})
  const [off, setOff] = useState<Record<string, boolean>>({})
  const [confirm, setConfirm] = useState(false)
  const [now, setNow] = useState<LibItem | null>(null)

  const ready = items.filter((i) => i.status === 'ready' && i.videoFile)
  const chosen = ready.filter((i) => !off[i.id])
  const timeOf = (i: LibItem) => times[i.id] ?? (i.suggested ? toLocalInput(i.suggested) : '')
  const url = `/api/accounts/${accountId}/posts`

  async function schedule() {
    const r = await run('POST', url, { items: chosen.map((i) => ({ shortId: i.id, publishAt: new Date(timeOf(i)).toISOString() })) })
    if (r.ok) setConfirm(false)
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
          <button type="button" className="btn secondary sm" onClick={() => setOff(chosen.length === ready.length ? Object.fromEntries(ready.map((i) => [i.id, true])) : {})}>{chosen.length === ready.length ? 'Clear selection' : 'Select all'}</button>
        </div>)}
      <div className="stack">
        {items.map((i) => {
          const can = i.status === 'ready' && !!i.videoFile
          return (
            <div key={i.id} className="card line">
              {can && <input type="checkbox" checked={!off[i.id]} onChange={(e) => setOff({ ...off, [i.id]: !e.target.checked })} aria-label={`Include ${i.title}`} />}
              {i.videoFile && <video className="thumb" src={`/api/videos/${i.videoFile}#t=1`} preload="metadata" muted playsInline />}
              <div className="grow">
                <b>{i.title}</b>
                <div className="small mute">{i.runNumber ? `Run ${i.runNumber} · ` : ''}{i.durationS ? `${Math.round(i.durationS)}s · ` : ''}{i.aiGenerated ? 'AI disclosure on' : ''}</div>
                <div className="btns" style={{ marginTop: 6 }}>
                  <span className={'pill ' + i.tone}>{i.label}</span>
                  <span className="pill plain">YouTube</span>
                  <span className="pill plain">Instagram: coming soon</span>
                </div>
              </div>
              {can ? (
                <label className="field-sm"><span>Publish time</span>
                  <input type="datetime-local" value={timeOf(i)} onChange={(e) => setTimes({ ...times, [i.id]: e.target.value })} /></label>
              ) : <span className="small mute">{i.post && i.status === 'scheduled' ? when(i.post.publishAt) : i.status === 'published' ? 'Posted' : 'Not scheduled'}</span>}
              <div className="btns">
                <Link className="btn secondary sm" href={`/accounts/${accountId}/shorts/${i.id}`}>{i.videoFile ? 'Watch' : 'Open'}</Link>
                {can && <button type="button" className="btn secondary sm" disabled={!connected} onClick={() => setNow(i)}>Post now</button>}
              </div>
            </div>)
        })}
      </div>

      {ready.length > 0 && (confirm ? (
        <div className="banner" style={{ marginTop: 16 }} role="alert">
          <span>{plural(chosen.length, 'short')} will be posted publicly at the times above. You can cancel any of them until 10 minutes before it goes out. Keep the app running at that time.</span>
          <span className="btns">
            <button type="button" className="btn secondary" onClick={() => setConfirm(false)}>Go back</button>
            <button type="button" className="btn" disabled={busy} onClick={() => void schedule()}><Spin on={busy} />Yes, schedule {plural(chosen.length, 'short')}</button>
          </span>
        </div>
      ) : (
        <div className="btns" style={{ marginTop: 16 }}>
          {backHref && <Link className="btn secondary" href={backHref}>Back to shorts</Link>}
          <button type="button" className="btn" disabled={!connected || chosen.length === 0 || chosen.some((i) => !timeOf(i))} onClick={() => setConfirm(true)}>Schedule {plural(chosen.length, 'short')}</button>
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
