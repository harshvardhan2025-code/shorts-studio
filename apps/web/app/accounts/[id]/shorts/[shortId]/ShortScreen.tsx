'use client'
import Link from 'next/link'
import { useState } from 'react'
import { checkColumns } from '@shorts/core/publishing'
import { Crumb } from '../../../../_components/Crumb'
import { PostNowBody, toLocalInput } from '../../../../_components/ScheduleList'
import { ScriptPanel, type ScriptInfo } from '../../../../_components/ScriptPanel'
import { Dialog, Spin, useAction } from '../../../../_components/ui'
import { when, type LibItem } from '../../../../_lib/types'

const CHIPS = ['Louder voice', 'Slower voice', 'Change the pictures', 'Stronger first line', 'Shorter']
type Ask = 'schedule' | 'now' | 'cancel' | 'discard' | null

export function ShortScreen({ item, prevId, nextId, connected, language, channel, total, position }: { item: LibItem; prevId: string | null; nextId: string | null; connected: boolean; language: string; channel: string; total: number; position: number }) {
  const { busy, error, run, router, setError } = useAction()
  const [ask, setAsk] = useState<Ask>(null)
  const [script, setScript] = useState<ScriptInfo | null>(null)
  const post = item.post
  const initial = post && item.status === 'scheduled' ? post.publishAt : item.suggested
  const [time, setTime] = useState(initial ? toLocalInput(initial) : '')
  const [chips, setChips] = useState<string[]>([])
  const [notes, setNotes] = useState('')

  // A test short has no channel: it can be watched and downloaded, not scheduled.
  const test = item.accountId === ''
  const base = test ? '/test' : `/accounts/${item.accountId}`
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

  const heading = test ? 'Watch and download' : item.status === 'ready' ? 'Watch and choose' : item.status === 'scheduled' ? 'Scheduled short' : item.status === 'published' ? 'Posted short' : 'Short'
  const tag = test ? (item.runNumber ? `Test run ${item.runNumber}` : 'Test run') : item.status === 'ready' ? (item.runNumber ? `Run ${item.runNumber}` : 'Ready') : item.status === 'scheduled' ? 'Scheduled' : item.status === 'published' ? 'Posted' : item.label
  const nav = (
    <span className="btns">
      {prevId && <Link className="btn secondary sm" href={`${base}/shorts/${prevId}`}>‹ Previous short</Link>}
      {nextId && <Link className="btn secondary sm" href={`${base}/shorts/${nextId}`}>Next short ›</Link>}
    </span>)

  return (
    <>
      <Crumb><Link href={test ? '/test' : `${base}/shorts`} style={{ color: 'inherit' }}>{test ? 'Test runs' : `${channel} · Shorts`}</Link> · {tag}</Crumb>
      <div className="ph" style={{ marginBottom: 16 }}>
        <div><h1>{heading}</h1></div>
        {(test || item.status !== 'ready') && nav}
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
          <div>
            <div className="btns" style={{ gap: 12 }}><h2 style={{ fontSize: 22 }}>{item.title}</h2><span className={'pill dot ' + item.tone}>{item.label}</span></div>
            <div className="small mute" style={{ marginTop: 6 }}>{item.runNumber ? <Link href={test ? `/test/${item.runId}` : `${base}/runs/${item.runId}`} style={{ color: 'inherit' }}>{test ? 'Test run' : 'Run'} {item.runNumber}</Link> : 'Earlier run'} · made {when(item.createdAt)}{item.sample ? ' · Sample' : ''}{item.aiGenerated ? ' · AI disclosure on' : ''}</div>
          </div>
          <div className="grid g2" style={{ alignItems: 'stretch' }}>
            <div className="card">
              <h2 className="sec-t">Checks</h2>
              <ul className="checklist">
                {columns.map((c) => c.result && (
                  <li key={c.key}><span className={'ck ' + (c.result.level === 'fail' ? 'bad' : 'ok')} aria-hidden="true">{c.result.level === 'fail' ? '!' : '✓'}</span><span>{c.label}</span><b className={c.result.level === 'fail' ? 'f' : ''}>{c.result.level === 'fail' ? c.result.detail : 'Pass'}</b></li>))}
                {others.map((c) => <li key={c.check}><span className="ck bad" aria-hidden="true">!</span><span>{c.detail}</span><b className="f">Blocked</b></li>)}
              </ul>
              {item.checks.length === 0 && <span className="small mute">This short was not checked.</span>}
            </div>
            <div className="card">
              <h2 className="sec-t">Caption</h2>
              <p className="small" style={{ margin: '0 0 12px' }}>{item.description} {item.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}</p>
              <h2 className="sec-t">Script</h2>
              <p className="small" style={{ margin: '0 0 10px' }}>Hook: {item.hook || 'No script'}</p>
              <button type="button" className="btn secondary sm" disabled={!item.script}
                onClick={() => setScript({ title: item.title, script: item.script, durationS: item.durationS, language, status: item.label })}>See full script</button>
            </div>
          </div>

          {test && item.videoFile && (
            <div className="card">
              <h2 className="sec-t">Download</h2>
              <p className="small mute">To post this short, link a channel. Test shorts move to its Ready tray.</p>
              <div className="btns"><a className="btn" href={`/api/videos/${item.videoFile}`} download={`${item.title}.mp4`}>Download</a></div>
              <p className="small mute" style={{ margin: '10px 0 0' }}>{total > 1 ? `Short ${position} of ${total} from ${item.runNumber ? `test run ${item.runNumber}` : 'this run'}.` : ''}</p>
            </div>)}
          {item.status === 'ready' && !test && (
            <div className="card">
              <h2 className="sec-t">When and where</h2>
              <dl className="kv2">
                <dt>Platforms</dt><dd>YouTube <span className="mute">· Instagram coming soon</span></dd>
                <dt>Time</dt><dd><input type="datetime-local" value={time} aria-label="Publish time (next free slot)" onChange={(e) => setTime(e.target.value)} style={{ width: 'auto' }} /> <span className="small mute">{time ? `${when(new Date(time).toISOString())} (next free slot)` : ''}</span></dd>
              </dl>
            </div>)}
          {item.status === 'ready' && !test && (
            <div>
              <div className="row">
                <span className="btns">
                  <button type="button" className="btn" disabled={!connected || !time || !item.videoFile} onClick={() => open('schedule')}>Schedule this short</button>
                  <button type="button" className="btn secondary" disabled={!connected || !item.videoFile} onClick={() => open('now')}>Post now</button>
                  <button type="button" className="btn danger" onClick={() => open('discard')}>Discard</button>
                </span>
                {nav}
              </div>
              <p className="small mute" style={{ margin: '10px 0 0' }}>Schedule and Post now ask you to confirm first.{total > 1 ? ` Short ${position} of ${total} from ${item.runNumber ? `Run ${item.runNumber}` : 'this run'}.` : ''}</p>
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
                <button type="button" className="btn" disabled={busy} onClick={() => void act('POST', test ? `/api/test-runs/shorts/${item.id}/remake` : `/api/accounts/${item.accountId}/shorts/${item.id}/remake`, { chips, notes })}>
                  <Spin on={busy} />{item.status === 'failed' ? 'Retry' : 'Remake this short'}</button>
                {!test && <button type="button" className="btn danger" onClick={() => open('discard')}>{item.status === 'failed' ? 'Dismiss' : 'Discard'}</button>}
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
