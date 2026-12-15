'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useLatestRun } from '../../../_lib/useLatestRun'
import { StepDetail } from '../../../_components/StepDetail'
import { STAGES, profileReady, type AccountView } from '../../../_lib/types'

export default function PipelinePage() {
  const { id } = useParams<{ id: string }>()
  const { run, loading, starting, error, start, running } = useLatestRun(id)
  const [acct, setAcct] = useState<AccountView | null>(null)
  const [picked, setPicked] = useState<number | null>(null)

  useEffect(() => { const q = new URLSearchParams(window.location.search).get('step'); if (q !== null && /^[0-3]$/.test(q)) setPicked(Number(q)) }, [])
  useEffect(() => {
    void (async () => {
      const d: { accounts: AccountView[] } = await (await fetch('/api/accounts', { cache: 'no-store' })).json()
      setAcct(d.accounts.find((x) => x.id === id) ?? null)
    })()
  }, [id])

  // Guardrail: running again while many shorts are still unscheduled usually means wasted work, so ask first.
  async function guardedStart() {
    const cadence = acct?.profile.schedule.cadencePerWeek
    const limit = Math.max(3, (cadence && cadence > 0 ? cadence : 3) * 2) // about two weeks of posting
    try {
      const r = await fetch(`/api/accounts/${id}/shorts?filter=unscheduled`, { cache: 'no-store' })
      const n = r.ok ? ((await r.json()) as { counts: { unscheduled: number } }).counts.unscheduled : 0
      if (n >= limit && !window.confirm(`You still have ${n} shorts that are not scheduled (about two weeks of posts). Run the pipeline anyway?\n\nTip: schedule them first on the Schedule page.`)) return
    } catch { /* if the check fails, do not block the run */ }
    start()
  }

  const ready = !!acct && profileReady(acct.profile)
  const canRun = ready && acct!.status === 'connected' && !running && !starting
  const stageIdx = run ? (run.status === 'done' ? STAGES.length : Math.max(0, STAGES.indexOf(run.stage))) : -1
  const ok = run?.result.shorts.filter((s) => s.state === 'ready').length ?? 0
  const cost = run ? run.result.discoverUsd + run.result.shorts.reduce((a, s) => a + s.costUsd, 0) : 0
  // Show the step being worked on while running, the last step when finished, unless the user clicked one.
  const view = picked ?? (run ? (run.status === 'done' ? STAGES.length - 1 : Math.min(stageIdx, STAGES.length - 1)) : 0)
  const sampleMode = run ? !!run.sample : true

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">Step 2</div><h1>Pipeline</h1>
          <p>One press researches trending topics, picks the best, writes and produces the shorts, and checks them automatically. No manual step until scheduling.</p></div>
        <button className="btn lg" onClick={() => void guardedStart()} disabled={!canRun}>{(running || starting) && <span className="spin" />}{running || starting ? 'Running…' : sampleMode ? 'Run sample pipeline' : 'Run pipeline'}</button>
      </div>

      {acct && !ready && (
        <div className="banner warn"><span>Add a channel name and niche in the profile before running.</span><Link className="btn sm" href={`/accounts/${id}/profile`}>Open profile</Link></div>)}
      {error && <div className="banner bad"><span>{error}</span></div>}
      {run?.sample && (
        <div className="banner warn"><span><b>Sample data.</b> Trend research, scripts and videos need AI and video provider keys, which are not connected yet. The results are placeholders to test the flow. Nothing comes from your channel and none of it is saved to your profile.</span></div>)}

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
            <div className="tile"><b>${cost.toFixed(2)}</b><span>cost{run.sample ? ' (sample)' : ''}</span></div>
          </div>
          <div className="card" style={{ marginBottom: 16 }}><StepDetail run={run} step={view} accountId={id} /></div>
          {run.status === 'done' && (
            <div className="row">
              <span className="small mute">Run finished. {ok} of {run.result.shorts.length} shorts are ready and saved in All generated.</span>
              <span style={{ display: 'flex', gap: 10 }}>
                <Link className="btn secondary" href={`/accounts/${id}/shorts`}>All generated</Link>
                {ok > 0 && <Link className="btn" href={`/accounts/${id}/schedule?run=${run.id}`}>Schedule these {ok} →</Link>}
              </span>
            </div>)}
        </>
      ) : (
        !loading && <div className="empty"><h3>No run yet for this account</h3><p style={{ margin: 0 }}>{ready ? 'Press the button above to start.' : 'Complete the profile first.'}</p></div>)}
    </>
  )
}
