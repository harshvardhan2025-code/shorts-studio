'use client'
import Link from 'next/link'
import { useState } from 'react'
import { checkColumns } from '@shorts/core/publishing'
import { PostNowBody, toLocalInput } from '../../../../_components/ScheduleList'
import { ScriptPanel, type ScriptInfo } from '../../../../_components/ScriptPanel'
import { Dialog, Spin, useAction } from '../../../../_components/ui'
import { when, type LibItem } from '../../../../_lib/types'

const CHIPS = ['Louder voice', 'Slower voice', 'Change the pictures', 'Stronger first line', 'Shorter']
type Ask = 'schedule' | 'now' | 'cancel' | 'discard' | null

export function ShortScreen({ item, prevId, nextId, connected, language }: { item: LibItem; prevId: string | null; nextId: string | null; connected: boolean; language: string }) {
  const { busy, error, run, router, setError } = useAction()
  const [ask, setAsk] = useState<Ask>(null)
  const [script, setScript] = useState<ScriptInfo | null>(null)
  const post = item.post
  const initial = post && item.status === 'scheduled' ? post.publishAt : item.suggested
  const [time, setTime] = useState(initial ? toLocalInput(initial) : '')
  const [chips, setChips] = useState<string[]>([])
  const [notes, setNotes] = useState('')

  const base = `/accounts/${item.accountId}`
  const postsUrl = `${base.replace('/accounts', '/api/accounts')}/posts`
  const { columns, others } = checkColumns(item.checks)
  const changed = post && time !== toLocalInput(post.publishAt)
  const needsWork = item.status === 'attention' && !post
  const open = (a: Ask) => { setError(''); setAsk(a) }
  const close = () => setAsk(null)
  const iso = () => new Date(time).toISOString()

  async function act(method: string, url: string, body?: unknown) {
    const r = await run(method, url, body)
    if (r.ok) close()
    return r
  }
  async function discard() {
    const r = await run('DELETE', `/api/accounts/${item.accountId}/shorts/${item.id}`)
    if (r.ok) router.push(`${base}/shorts`)
  }

  return (
    <>
      <div className="ph">
        <div><Link className="small" href={`${base}/shorts`}>‹ All shorts</Link><h1>{item.title}</h1>
          <p>{item.runNumber ? <Link href={`${base}/runs/${item.runId}`}>Run {item.runNumber}</Link> : 'Earlier run'} · made {when(item.createdAt)}</p></div>
        <div className="btns">
          {prevId && <Link className="btn secondary sm" href={`${base}/shorts/${prevId}`}>‹ Previous short</Link>}
          {nextId && <Link className="btn secondary sm" href={`${base}/shorts/${nextId}`}>Next short ›</Link>}
        </div>
      </div>

      {error && !ask && <div className="banner bad">{error}</div>}
      {post?.error && <div className="banner bad"><span>{post.error}</span></div>}
      {item.status === 'failed' && <div className="banner bad"><span>This short could not be made. {item.error} The other shorts in the run are not affected.</span></div>}
      {item.status === 'remaking' && <div className="banner"><span><span className="spin" /> Being remade. This takes a couple of minutes; you are told when it is ready.</span></div>}

      <div className="watch">
        <div>
          {item.videoFile
            ? <video key={item.videoFile} className="player" src={`/api/videos/${item.videoFile}#t=0.5`} controls playsInline preload="metadata" />
            : <div className="player" style={{ display: 'grid', placeItems: 'center', color: '#fff', padding: 20, textAlign: 'center' }}>No video was made</div>}
        </div>

        <div className="stack">
          <div className="card">
            <div className="btns" style={{ marginBottom: 12 }}>
              <span className={'pill ' + item.tone}>{item.label}</span>
              {item.sample && <span className="pill plain">Sample</span>}
              {item.aiGenerated && <span className="pill plain">AI disclosure on</span>}
            </div>
            <h2 className="sec-t">Checks</h2>
            <div className="btns">
              {columns.map((c) => c.result && <span key={c.key} className={'pill ' + (c.result.level === 'fail' ? 'bad' : 'ok')}>{c.label}: {c.result.level === 'fail' ? c.result.detail : 'Pass'}</span>)}
              {others.map((c) => <span key={c.check} className="pill bad">{c.detail}</span>)}
              {item.checks.length === 0 && <span className="small mute">This short was not checked.</span>}
            </div>
            <div className="sub" style={{ marginTop: 14, marginBottom: 0 }}>
              <div className="tiny mute">Hook</div><b>{item.hook || 'No script'}</b>
              <div><button type="button" className="btn secondary sm" style={{ marginTop: 8 }} disabled={!item.script}
                onClick={() => setScript({ title: item.title, script: item.script, durationS: item.durationS, language, status: item.label })}>See full script</button></div>
            </div>
            <p className="small mute" style={{ marginBottom: 0 }}>{item.description} {item.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}</p>
          </div>

          {item.status === 'ready' && (
            <div className="card">
              <h2 className="sec-t">When and where</h2>
              <div className="line">
                <label className="field-sm grow"><span>Publish time (next free slot)</span><input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} /></label>
                <span className="pill plain">YouTube</span><span className="pill plain">Instagram: coming soon</span>
              </div>
              <div className="btns" style={{ marginTop: 16 }}>
                <button type="button" className="btn" disabled={!connected || !time || !item.videoFile} onClick={() => open('schedule')}>Schedule this short</button>
                <button type="button" className="btn secondary" disabled={!connected || !item.videoFile} onClick={() => open('now')}>Post now</button>
                <button type="button" className="btn danger" onClick={() => open('discard')}>Discard</button>
              </div>
            </div>)}

          {item.status === 'scheduled' && post && (
            <div className="card">
              <h2 className="sec-t">Change schedule</h2>
              <p className="small mute">Goes out {when(post.publishAt)} on YouTube.</p>
              {post.locked ? (
                <>
                  <p className="small">YouTube already has this video, or is about to, so it can only be changed there.</p>
                  {post.platformVideoId && <a className="btn secondary" target="_blank" rel="noreferrer" href={`https://studio.youtube.com/video/${post.platformVideoId}/edit`}>Open in YouTube Studio</a>}
                </>
              ) : (
                <>
                  <label className="field-sm"><span>Date and time</span><input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} /></label>
                  <div className="btns" style={{ marginTop: 14 }}>
                    <button type="button" className="btn" disabled={!changed || busy} onClick={() => void act('PATCH', `${postsUrl}/${post.id}`, { publishAt: iso() })}><Spin on={busy} />Save changes</button>
                    <button type="button" className="btn secondary" disabled={!changed} onClick={() => setTime(toLocalInput(post.publishAt))}>Undo changes</button>
                    <button type="button" className="btn secondary" disabled={!connected} onClick={() => open('now')}>Post now</button>
                    <button type="button" className="btn danger" onClick={() => open('cancel')}>Cancel schedule</button>
                  </div>
                </>)}
            </div>)}

          {item.status === 'published' && post?.platformVideoId && (
            <div className="card">
              <h2 className="sec-t">Posted {when(post.publishAt)}</h2>
              <div className="btns">
                <a className="btn" target="_blank" rel="noreferrer" href={`https://www.youtube.com/shorts/${post.platformVideoId}`}>Open on YouTube</a>
                <Link className="btn secondary" href={`${base}/analytics`}>See analytics</Link>
              </div>
            </div>)}

          {item.status === 'attention' && post && (
            <div className="card">
              <h2 className="sec-t">YouTube did not take this post</h2>
              <div className="btns">
                <button type="button" className="btn" disabled={busy || !connected} onClick={() => void act('POST', `${postsUrl}/${post.id}`)}><Spin on={busy} />Retry</button>
                <button type="button" className="btn secondary" disabled={busy} onClick={() => void act('DELETE', `${postsUrl}/${post.id}`)}>Pick a new time</button>
                <button type="button" className="btn danger" onClick={() => open('discard')}>Discard</button>
              </div>
              <p className="small mute">Check YouTube Studio first: an interrupted upload may already be there.</p>
            </div>)}

          {(needsWork || item.status === 'failed') && (
            <div className="card">
              <h2 className="sec-t">{item.status === 'failed' ? 'Try again' : 'What should change?'}</h2>
              {needsWork && (
                <>
                  <div className="btns" style={{ marginBottom: 10 }}>
                    {CHIPS.map((c) => <button key={c} type="button" className="tab" aria-pressed={chips.includes(c)}
                      style={chips.includes(c) ? { borderColor: 'var(--acc)', background: 'var(--sel)', color: 'var(--ink)' } : undefined}
                      onClick={() => setChips(chips.includes(c) ? chips.filter((x) => x !== c) : [...chips, c])}>{c}</button>)}
                  </div>
                  <textarea aria-label="Notes for the remake (optional)" maxLength={500} placeholder="Optional, for example: use a brighter picture for scene 2" value={notes} onChange={(e) => setNotes(e.target.value)} />
                  <p className="small mute">With no notes, only what the checks found is fixed. A remake costs the same as a new short.</p>
                </>)}
              <div className="btns">
                <button type="button" className="btn" disabled={busy} onClick={() => void act('POST', `/api/accounts/${item.accountId}/shorts/${item.id}/remake`, { chips, notes })}>
                  <Spin on={busy} />{item.status === 'failed' ? 'Retry' : 'Remake this short'}</button>
                <button type="button" className="btn danger" onClick={() => open('discard')}>{item.status === 'failed' ? 'Dismiss' : 'Discard'}</button>
              </div>
            </div>)}
        </div>
      </div>

      <ScriptPanel info={script} onClose={() => setScript(null)} />

      <Dialog open={ask === 'schedule'} onClose={close} title="Schedule this short?">
        <p>It will be posted publicly at this time. You can cancel it until 10 minutes before. Keep the app running at that time.</p>
        <dl className="kv sub"><dt>Short</dt><dd>{item.title}</dd><dt>Time</dt><dd>{time && when(new Date(time).toISOString())}</dd><dt>Platform</dt><dd>YouTube</dd></dl>
        {error && <div className="banner bad">{error}</div>}
        <div className="btns">
          <button type="button" className="btn secondary" onClick={close}>Go back</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void act('POST', postsUrl, { items: [{ shortId: item.id, publishAt: iso() }] })}><Spin on={busy} />Yes, schedule 1 short</button>
        </div>
      </Dialog>
      <Dialog open={ask === 'now'} onClose={close} title="Post this short now?">
        <PostNowBody item={item} busy={busy} error={error} onNo={close} onYes={() => void act('POST', postsUrl, { now: true, items: [{ shortId: item.id }] })} />
      </Dialog>
      <Dialog open={ask === 'cancel'} onClose={close} title="Cancel this schedule?">
        {post && (
          <>
            <p>The short will not be posted. It goes back to Ready to schedule. No credits are used.</p>
            <dl className="kv sub"><dt>Short</dt><dd>{item.title}</dd><dt>Was set for</dt><dd>{when(post.publishAt)}</dd><dt>Platform</dt><dd>YouTube</dd></dl>
            {error && <div className="banner bad">{error}</div>}
            <div className="btns">
              <button type="button" className="btn secondary" onClick={close}>Keep it scheduled</button>
              <button type="button" className="btn danger" disabled={busy} onClick={() => void act('DELETE', `${postsUrl}/${post.id}`)}><Spin on={busy} />Yes, cancel schedule</button>
            </div>
          </>)}
      </Dialog>
      <Dialog open={ask === 'discard'} onClose={close} title="Discard this short?">
        <p>“{item.title}” and its script will be deleted. This cannot be undone, and credits already used are not returned.</p>
        {error && <div className="banner bad">{error}</div>}
        <div className="btns">
          <button type="button" className="btn secondary" onClick={close}>Keep it</button>
          <button type="button" className="btn danger" disabled={busy} onClick={() => void discard()}><Spin on={busy} />Yes, discard</button>
        </div>
      </Dialog>
    </>
  )
}
