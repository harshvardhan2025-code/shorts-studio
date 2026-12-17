'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useLatestRun } from '../../../_lib/useLatestRun'
import { StepDetail } from '../../../_components/StepDetail'
import { STAGES, profileReady, type AccountView, type RunSummary } from '../../../_lib/types'

const at = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function PipelinePage() {
  const { id } = useParams<{ id: string }>()
  const [pin, setPin] = useState<string | null>(null) // null = follow the latest run
  const { run, loading, starting, error, start, running } = useLatestRun(id, pin)
  const [history, setHistory] = useState<RunSummary[]>([])
  const [open, setOpen] = useState(false) // run list is collapsed by default
  const [acct, setAcct] = useState<AccountView | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [credits, setCredits] = useState<{ balanceMicros: number; basic: boolean; perShortUsd: number } | null>(null)

  useEffect(() => { const q = new URLSearchParams(window.location.search).get('step'); if (q !== null && /^[0-3]$/.test(q)) setPicked(Number(q)) }, [])
  useEffect(() => {
    void (async () => {
      const d: { accounts: AccountView[] } = await (await fetch('/api/accounts', { cache: 'no-store' })).json()
      setAcct(d.accounts.find((x) => x.id === id) ?? null)
    })()
  }, [id])

  // Run history: reload when the shown run changes state (started, finished) so every run appears in the list.
  useEffect(() => {
    void (async () => {
      const r = await fetch(`/api/runs?accountId=${id}`, { cache: 'no-store' })
      if (r.ok) setHistory(await r.json())
    })()
  }, [id, run?.id, run?.status, starting])

  // Balance and the rough cost of a short, refreshed when a run starts or ends.
  useEffect(() => {
    void (async () => {
      const r = await fetch('/api/usage/balance', { cache: 'no-store' })
      if (r.ok) setCredits(await r.json())
    })()
  }, [run?.status, starting])

  const live = history.find((h) => h.status === 'running')
  const shown = history.find((h) => h.id === run?.id) ?? history[0] // the run being viewed
  useEffect(() => { if (live && pin && pin !== live.id) setPin(null) }, [live, pin])

  // Guardrail: running again while many shorts are still unscheduled usually means wasted work, so ask first.
  async function guardedStart() {
    const cadence = acct?.profile.schedule.cadencePerWeek
    const limit = Math.max(3, (cadence && cadence > 0 ? cadence : 3) * 2) // about two weeks of posting
    try {
      const r = await fetch(`/api/accounts/${id}/shorts?filter=unscheduled`, { cache: 'no-store' })
      const n = r.ok ? ((await r.json()) as { counts: { unscheduled: number } }).counts.unscheduled : 0
      if (n >= limit && !window.confirm(`You still have ${n} shorts that are not scheduled (about two weeks of posts). Run the pipeline anyway?\n\nTip: schedule them first on the Schedule page.`)) return
    } catch { /* if the check fails, do not block the run */ }
    const rid = await start()
    if (rid) { setPin(null); setPicked(null); setOpen(false) }
  }

  const ready = !!acct && profileReady(acct.profile)
  const canRun = ready && acct!.status === 'connected' && !running && !starting
  const stageIdx = run ? (run.status === 'done' ? STAGES.length : Math.max(0, STAGES.indexOf(run.stage))) : -1
  const ok = run?.result.shorts.filter((s) => s.state === 'ready').length ?? 0
  const cost = run ? run.result.discoverUsd + run.result.shorts.reduce((a, s) => a + s.costUsd, 0) : 0
  // Show the step being worked on while running, the last step when finished, unless the user clicked one.
  const view = picked ?? (run ? (run.status === 'done' ? STAGES.length - 1 : Math.min(stageIdx, STAGES.length - 1)) : 0)
  const sampleMode = run ? !!run.sample && !run.result.research : true
  // Real Basic video: said by a live run, or seen in a saved run's usage (pictures were paid for).
  const basicVideo = !!run && (run.media === 'basic' || run.result.shorts.some((s) => s.usage?.some((u) => u.step === 'image')))
  const n = acct?.profile.shortsPerRun ?? 3

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">Step 2</div><h1>Pipeline</h1>
          <p>One press researches trending topics, picks the best, writes and produces the shorts, and checks them automatically. No manual step until scheduling.</p></div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
          <button className="btn lg" onClick={() => void guardedStart()} disabled={!canRun}>{(running || starting) && <span className="spin" />}{running || starting ? 'Running…' : sampleMode ? 'Run sample pipeline' : 'Run pipeline'}</button>
          {credits && (
            <Link href="/usage" className="tiny mute">
              Balance {(credits.balanceMicros / 1e6).toFixed(4)} credits{credits.basic ? ` · about ${credits.perShortUsd.toFixed(2)} per short, ${(credits.perShortUsd * n).toFixed(2)} for ${n}` : ''}
            </Link>)}
        </div>
      </div>

      {acct && !ready && (
        <div className="banner warn"><span>Add a channel name and niche in the profile before running.</span><Link className="btn sm" href={`/accounts/${id}/profile`}>Open profile</Link></div>)}
      {error && <div className="banner bad"><span>{error}</span></div>}
      {run?.result.stopped && <div className="banner warn"><span>{run.result.stopped}</span><Link className="btn sm" href="/usage">Usage</Link></div>}
      {run?.result.research && run.sample && !basicVideo && (
        <div className="banner warn"><span><b>Real topics and scripts, placeholder video.</b> Topics come from YouTube and Google Trends, and Gemini wrote the scripts. Voice and visuals are not connected yet.</span></div>)}
      {run?.sample && !run.result.research && (
        <div className="banner warn"><span><b>Sample data.</b> Real topics and scripts need GEMINI_API_KEY in apps/web/.env.local. Video providers are not connected yet. The results are placeholders to test the flow. Nothing comes from your channel and none of it is saved to your profile.</span></div>)}

      {history.length > 0 && (
        <div className="card flat" style={{ marginBottom: 16 }}>
          {/* While a run is going, only that run is shown. Otherwise the list is collapsed until asked for. */}
          {live ? (
            <div className="runs" style={{ paddingTop: 10 }}>
              <div className="runrow on" style={{ cursor: 'default' }}>
                <span className="when">{at(live.startedAt)}</span>
                <span className="pill"><span className="spin" style={{ width: 10, height: 10 }} />Running · {live.stage}</span>
                {live.sample && <span className="pill warn">Sample</span>}
                <span className="small mute sum">Other runs are hidden until this one finishes</span>
              </div>
            </div>
          ) : (
            <>
              <button className="runhead" onClick={() => setOpen(!open)} aria-expanded={open}>
                <span className="sec-t" style={{ margin: 0 }}>Runs <span className="count">{history.length}</span></span>
                <span className="small mute">{open ? 'Hide runs' : `${shown.id === history[0]!.id ? 'Latest' : 'Viewing'} ${at(shown.startedAt)}`}<span className="chev" aria-hidden>{open ? '▴' : '▾'}</span></span>
              </button>
              {open && (
                <div className="runs">
                  {history.map((h, i) => (
                    <button key={h.id} className={'runrow ' + (run?.id === h.id ? 'on' : '')} onClick={() => { setPin(h.id); setPicked(null); setOpen(false) }}>
                      <span className="when">{at(h.startedAt)}{i === 0 && <span className="pill" style={{ marginLeft: 8 }}>latest</span>}</span>
                      <span className={'pill ' + (h.status === 'done' ? 'ok' : 'bad')}>{h.status === 'done' ? 'Done' : 'Failed'}</span>
                      {h.sample && <span className="pill warn">Sample</span>}
                      <span className="small mute sum">{h.topicCount} {h.topicCount === 1 ? 'topic' : 'topics'} · {h.readyCount} of {h.shortCount} {h.shortCount === 1 ? 'short' : 'shorts'} ready · {h.costUsd.toFixed(4)} credits</span>
                    </button>))}
                </div>)}
            </>)}
        </div>)}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="stepper">
          {STAGES.map((s, i) => (
            <div key={s} role="button" tabIndex={0} onClick={() => setPicked(i)} onKeyDown={(e) => e.key === 'Enter' && setPicked(i)} className={'st clk ' + (i < stageIdx ? 'done' : i === stageIdx ? 'active' : '') + (run && view === i ? ' view' : '')}><div className="c">{i < stageIdx ? '✓' : i + 1}</div>{s}</div>))}
          <div role="button" tabIndex={0} onClick={() => setPicked(STAGES.length)} onKeyDown={(e) => e.key === 'Enter' && setPicked(STAGES.length)} className={'st clk human ' + (run?.status === 'done' ? 'active' : '') + (run && view === STAGES.length ? ' view' : '')}><div className="c" title="The only manual step">★</div>Schedule (you)</div>
        </div>
        {running && <div className="bar" style={{ marginTop: 18 }}><i style={{ width: `${Math.max(8, ((stageIdx + 0.5) / STAGES.length) * 100)}%` }} /></div>}
        {run?.status === 'failed' && <p style={{ color: 'var(--bad)', marginBottom: 0 }}>Run failed: {run.error}</p>}
      </div>

      {run ? (
        <>
          {!picked && picked !== 0 && <p className="small mute" style={{ margin: '0 0 12px' }}>Click any step above to see what it did in this run.</p>}
          <div className="grid" style={{ marginBottom: 16, gridTemplateColumns: "repeat(3,1fr)" }}>
            <div className="tile"><b>{run.result.topics.length}</b><span>topics found, best {run.result.selected.length} picked automatically</span></div>
            <div className="tile"><b>{ok}</b><span>shorts ready</span></div>
            <div className="tile"><b>{cost.toFixed(4)}</b><span>{run.sample && !run.result.research && !basicVideo ? 'cost (sample, not charged)' : <>credits used · <Link href="/usage">details</Link></>}</span></div>
          </div>
          <div className="card" style={{ marginBottom: 16 }}><StepDetail run={run} step={view} accountId={id} /></div>
          {run.status === 'done' && (
            <div className="row">
              <span className="small mute">Run finished. {ok} of {run.result.shorts.length} shorts are ready and saved in Shorts.</span>
              <span style={{ display: 'flex', gap: 10 }}>
                <Link className="btn secondary" href={`/accounts/${id}/shorts?tab=all`}>All shorts</Link>
                {ok > 0 && <Link className="btn" href={`/accounts/${id}/shorts?run=${run.id}`}>Schedule these {ok} →</Link>}
              </span>
            </div>)}
        </>
      ) : (
        !loading && <div className="empty"><h3>No run yet for this account</h3><p style={{ margin: 0 }}>{ready ? 'Press the button above to start.' : 'Complete the profile first.'}</p></div>)}
    </>
  )
}
