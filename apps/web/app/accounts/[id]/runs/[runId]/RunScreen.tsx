'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { checkColumns, CHECK_COLUMNS } from '@shorts/core/publishing'
import { Crumb } from '../../../../_components/Crumb'
import { RunSetup, type RunSetupProps } from '../../../../_components/RunSetup'
import { ScheduleList } from '../../../../_components/ScheduleList'
import { ScriptPanel, type ScriptInfo } from '../../../../_components/ScriptPanel'
import { currentStep, Tracker, type Step } from '../../../../_components/Tracker'
import { api, Dialog } from '../../../../_components/ui'
import { credits, fmt, plural, when, type LibItem, type RunShort, type RunView, type TopicCard } from '../../../../_lib/types'

const PROGRESS: Record<string, string> = {
  queued: 'Queued. Script comes first, then video.', scripting: 'Writing the script', voicing: 'Script ready, making the voice',
  visuals: 'Script and voice ready, making pictures', rendering: 'Putting the video together', checking: 'Checking the video',
  ready: 'Ready', needs_attention: 'Needs attention', failed: 'Could not be made', remaking: 'Being remade', not_made: 'Not made',
}
const HEAD: Record<Step, (v: RunView, running: boolean) => string> = {
  discover: (v, running) => (v.topics.length ? `${plural(v.topics.length, 'topic')} found${v.topics.every((t) => t.picked) ? ', all picked' : ''}` : running ? 'Looking for topics' : 'No topics found'),
  generate: (v, running) => (running ? `Making ${plural(v.planned, 'short')}` : `${plural(v.shorts.filter((s) => s.shortId).length, 'short')} made`),
  checks: () => 'Automatic checks',
  schedule: () => 'Schedule shorts from this run',
}
const SUB: Record<Step, (v: RunView) => string> = {
  discover: () => 'Bars compare each topic with the best one in this run.',
  generate: () => 'Each short gets a script, a voice, pictures and a render. You can leave this page; you are told when they are ready.',
  checks: () => 'We run basic checks on every short: length, format, audio, captions and file. Every short is tested; one that fails is redone once, and if it fails twice it needs your attention.',
  schedule: () => 'Pick when each checked short goes out. A short that needs attention can be fixed first.',
}
const FIT = { high: 'High', medium: 'Medium', low: 'Low' }
const PCT = { high: 100, medium: 66, low: 33 }

export function RunScreen({ initial, items, setup, connected, channel, canConnect = false }: { initial: RunView; items: LibItem[]; setup: RunSetupProps; connected: boolean; channel: string; canConnect?: boolean }) {
  const router = useRouter()
  const [view, setView] = useState(initial)
  const [picked, setPicked] = useState<Step | null>(null)
  const [why, setWhy] = useState<TopicCard | null>(null)
  const [script, setScript] = useState<ScriptInfo | null>(null)
  const [retrying, setRetrying] = useState<string | null>(null)
  const [retryError, setRetryError] = useState('')
  useEffect(() => setView(initial), [initial])

  useEffect(() => {
    if (view.status !== 'running') return
    const t = setInterval(async () => {
      const r = await api('GET', view.test ? `/api/test-runs/${view.id}` : `/api/runs/${view.id}?accountId=${view.accountId}`)
      if (!r.ok) return
      const next = r.data as unknown as RunView
      setView(next)
      if (next.status !== 'running') router.refresh()
    }, 1500)
    return () => clearInterval(t)
  }, [view.status, view.id, view.accountId, view.test, router])

  const test = !!view.test
  const base = test ? '/test' : `/accounts/${view.accountId}`
  const runHref = (id: string) => (test ? `/test/${id}` : `${base}/runs/${id}`)
  const files = items.filter((i) => i.videoFile)
  // Browsers allow one download per click, so the files are requested one after another.
  async function downloadAll() {
    for (const i of files) {
      const a = document.createElement('a')
      a.href = `/api/videos/${i.videoFile}`; a.download = `${i.title}.mp4`
      document.body.append(a); a.click(); a.remove()
      await new Promise((r) => setTimeout(r, 600))
    }
  }
  const step = picked ?? currentStep(view)
  const openScript = (s: RunShort) => setScript({ title: s.title, script: s.script, durationS: s.durationS, language: s.language, status: PROGRESS[s.state] ?? s.state })
  // A short that could not be made starts again from its saved topic: topic discovery is not repeated.
  async function retry(shortId: string) {
    setRetrying(shortId); setRetryError('')
    const r = await api('POST', view.test ? `/api/test-runs/shorts/${shortId}/remake` : `/api/accounts/${view.accountId}/shorts/${shortId}/remake`, { chips: [], notes: '' })
    setRetrying(null)
    if (r.ok) router.refresh()
    else setRetryError(String((r.data as { error?: string }).error ?? 'Could not start the retry.'))
  }
  const maxViews = Math.max(1, ...view.topics.map((t) => t.stats?.views30 ?? 0))
  const maxChannels = Math.max(1, ...view.topics.map((t) => t.stats?.channels ?? 0))
  const running = view.status === 'running'
  const made = view.shorts.filter((s) => s.shortId).length

  return (
    <>
      <Crumb>{test ? <>Test run {view.number}</> : <>Run {view.number} · {channel}</>}</Crumb>
      <Tracker view={view} shown={step} onPick={setPicked} />
      <div className="ph">
        <div>
          <h1>{HEAD[step](view, running)}</h1>
          <p>{SUB[step](view)}</p>
          <p className="tiny" style={{ margin: '6px 0 0' }}>{test ? 'Test run' : 'Run'} {view.number} · {when(view.startedAt)} · {plural(view.planned, 'short')}{view.sample ? ' · sample run' : ''}{view.costUsd > 0 && !view.sample ? ` · ${credits(view.costUsd)} credits used` : ''}</p>
        </div>
        {view.otherRuns.length > 1 && (
          <label className="field-sm"><span>Show run</span>
            <select value={view.id} onChange={(e) => router.push(runHref(e.target.value))}>
              {view.otherRuns.map((r) => <option key={r.id} value={r.id}>{test ? 'Test run' : 'Run'} {r.number}</option>)}
            </select></label>)}
      </div>

      {!running && (view.stopped || view.error) && (
        <div className="banner bad">
          <span><b>Run stopped.</b> {view.stopped ?? view.error} Only the AI calls already made are charged{made ? `; ${plural(made, 'short')} kept` : ''}.</span>
          <span className="btns">
            {view.stoppedKind === 'no_topics' && !test && <Link className="btn secondary sm" href={`${base}/profile`}>Edit profile</Link>}
            <RunSetup {...setup} label={view.stoppedKind === 'no_topics' ? 'Try again' : 'Run again'} />
          </span>
        </div>)}
      {running && <p className="small mute" role="status">About {view.minutesLeft} min left. You can leave this page; you are told when shorts are ready.</p>}

      {step === 'discover' && (
        view.topics.length === 0 ? <div className="empty"><h3>{running ? 'Looking for topics' : 'No topics found'}</h3><p>{running ? 'Checking what is working in your niche.' : 'This run stopped before it had topics.'}</p></div> : (
          <div className="grid g3">
            {view.topics.map((t) => (
              <div key={t.id} className="card">
                <div className="btns" style={{ marginBottom: 10 }}>
                  {t.picked && <span className="pill ok">Picked</span>}
                  {t.tags.map((x) => <span key={x} className="pill plain">{x}</span>)}
                </div>
                <b>{t.title}</b>
                {t.stats ? (
                  <div className="stack" style={{ marginTop: 12, gap: 8 }}>
                    <Stat label="Views, last 30 days" value={fmt(t.stats.views30)} pct={(t.stats.views30 / maxViews) * 100} />
                    <Stat label="Channels posting it" value={String(t.stats.channels)} pct={(t.stats.channels / maxChannels) * 100} />
                    <Stat label="Fit to your niche" value={FIT[t.stats.fit]} pct={PCT[t.stats.fit]} />
                    <Stat label="Freshness" value={t.stats.freshDays === null ? 'Unknown' : `${plural(t.stats.freshDays, 'day')} old`} pct={t.stats.freshDays === null ? 0 : Math.max(5, 100 - (t.stats.freshDays / 30) * 100)} />
                  </div>
                ) : <p className="small mute">No view numbers for this topic (sample data).</p>}
                <button type="button" className="btn secondary sm" style={{ marginTop: 14 }} onClick={() => setWhy(t)}>Why this topic</button>
              </div>))}
          </div>))}

      {step === 'generate' && (
        <div className="stack">
          {view.shorts.length === 0 && <div className="empty"><h3>{running ? 'Waiting for topics' : 'No shorts were made'}</h3></div>}
          {view.shorts.map((s) => (
            <div key={s.topicTitle} className="card line">
              <div className="grow"><b>{s.title}</b><div className="small mute">{s.state === 'remaking' && s.step ? `Being remade: ${s.step}` : PROGRESS[s.state] ?? s.state}{s.error && s.state !== 'remaking' ? `: ${s.error}` : ''}</div></div>
              {running && !['ready', 'needs_attention', 'failed'].includes(s.state) && s.state !== 'queued' && <span className="spin" aria-hidden />}
              {s.script && <button type="button" className="btn secondary sm" onClick={() => openScript(s)}>See script</button>}
              {!running && s.state === 'failed' && s.shortId && <button type="button" className="btn sm" disabled={retrying === s.shortId} onClick={() => void retry(s.shortId!)}>{retrying === s.shortId ? 'Starting…' : 'Try again'}</button>}
            </div>))}
          {retryError && <div className="banner bad" role="alert"><span>{retryError}</span></div>}
        </div>)}

      {step === 'checks' && (
        <>
          <div className="tblwrap"><table>
            <thead><tr><th>Short</th>{CHECK_COLUMNS.map((c) => <th key={c.key}>{c.label}</th>)}<th>Result</th></tr></thead>
            <tbody>{view.shorts.map((s) => {
              const { columns, others } = checkColumns(s.checks)
              return (
                <tr key={s.topicTitle}>
                  <td><b>{s.title}</b>{others.map((o) => <div key={o.check} className="small" style={{ color: 'var(--bad)' }}>Blocked: {o.detail}</div>)}</td>
                  {columns.map((c) => (
                    <td key={c.key}>{!c.result ? <span className="mute small">Not checked</span> : c.result.level === 'fail' ? <span className="pill bad">{c.result.detail}</span> : <span className="pill ok">Pass</span>}</td>))}
                  <td><span className={'pill ' + (s.state === 'ready' ? 'ok' : s.state === 'needs_attention' ? 'warn' : s.state === 'failed' ? 'bad' : 'plain')}>{PROGRESS[s.state] ?? s.state}</span></td>
                </tr>)
            })}</tbody>
          </table></div>
          {!running && made > 0 && <div className="btns" style={{ marginTop: 16 }}>
            {items.some((i) => i.status === 'ready')
              ? <Link className="btn" href={`${base}/shorts/${[...items].reverse().find((i) => i.status === 'ready')!.id}`}>{test ? 'Watch and download shorts' : 'Watch and choose shorts'}</Link>
              : <Link className="btn" href={test ? `${base}/shorts/${items.at(-1)?.id ?? ''}` : `${base}/shorts?tab=attention`}>Open shorts that need attention</Link>}
            {test && files.length > 1 && <button type="button" className="btn secondary" onClick={() => void downloadAll()}>Download all</button>}
          </div>}
          {test && !running && made > 0 && (
            <div className="banner" style={{ marginTop: 16 }}>
              <span><b>Want to post these?</b> Test shorts can’t be scheduled yet. Link a channel and they move to its Ready tray.</span>
              <span className="btns">{canConnect ? <a className="btn sm" href="/api/oauth/youtube/start">Connect YouTube</a> : <button type="button" className="btn sm" disabled>Connect YouTube</button>}</span>
            </div>)}
        </>)}

      {step === 'schedule' && (
        items.length === 0 ? <div className="empty"><h3>Nothing to schedule yet</h3><p>Finished shorts appear here.</p></div>
          : <ScheduleList accountId={view.accountId} items={items} connected={connected} backHref={`${base}/shorts`} />)}

      <ScriptPanel info={script} onClose={() => setScript(null)} />
      <Dialog open={!!why} onClose={() => setWhy(null)} title="Why this topic" side>
        {why && (
          <>
            <h3>{why.title}</h3>
            <p className="mute">{why.angle}</p>
            {why.stats ? (
              <ul className="small">
                <li>{fmt(why.stats.views30)} views in 30 days across {plural(why.stats.channels, 'channel')}.</li>
                <li>Fit to your niche: {FIT[why.stats.fit]}. {why.fitReason}</li>
                {why.stats.freshDays !== null && <li>Newest video is {plural(why.stats.freshDays, 'day')} old.</li>}
              </ul>
            ) : <p className="small mute">This is a sample topic, so there is no view data.</p>}
            <div className="sub"><div className="tiny mute">Hook idea</div>{why.hook}</div>
            {why.evidence.length > 0 && <>
              <h3 className="sec-t" style={{ marginTop: 16 }}>Source videos</h3>
              {why.evidence.slice(0, 5).map((e) => (
                <div key={e.videoId} className="sub">
                  <b className="small">{e.title}</b>
                  <div className="tiny mute">{e.channel} · {fmt(e.views)} views · {plural(e.ageDays, 'day')} old</div>
                  <a className="small" href={`https://www.youtube.com/watch?v=${e.videoId}`} target="_blank" rel="noreferrer">Open on YouTube</a>
                </div>))}
            </>}
            {!why.evidence.length && why.sources.map((u, i) => <p key={u} className="small"><a href={u} target="_blank" rel="noreferrer">Source {i + 1}</a></p>)}
          </>)}
      </Dialog>
    </>
  )
}

function Stat({ label, value, pct }: { label: string; value: string; pct: number }) {
  return (
    <div className="stat">
      <div><span>{label}</span><b>{value}</b></div>
      <div className="bar"><i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>
    </div>
  )
}
