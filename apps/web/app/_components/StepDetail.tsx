import Link from 'next/link'
import type { Run } from '../_lib/types'
import { ResearchView } from './ResearchView'

const chips = (xs: string[]) => <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{xs.map((x) => <span key={x} className="pill">{x}</span>)}</div>
const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: 12, padding: '7px 0', borderTop: '1px solid var(--line)' }}><span className="small mute">{k}</span><div>{children}</div></div>)

/** What one pipeline step did in this run. `step` is 0-based (0 Discover, 1 Generate, 2 Checks, 3 Schedule). */
export function StepDetail({ run, step, accountId }: { run: Run; step: number; accountId: string }) {
  const r = run.result
  const empty = <p className="small mute" style={{ margin: 0 }}>This step has not run yet.</p>

  if (step === 0 && r.research) return (
    <>
      <h3>Discover</h3>
      <ResearchView report={r.research} picked={r.selected.map((x) => x.title)} />
    </>)

  if (step === 0) return (
    <>
      <h3>Discover</h3>
      <p className="small mute">Searches for trending ideas using keywords from your profile, scores each one, and automatically picks the best. Banned topics and anything too close to your recent shorts are skipped.</p>
      {r.enrich && <Row k="Searched for">{chips(r.enrich.keywords)}</Row>}
      {r.topics.length === 0 ? empty : <div className="tblwrap"><table>
        <thead><tr><th>Idea</th><th style={{ width: 110 }}>Score</th><th style={{ width: 80 }}>Sources</th><th style={{ width: 90 }} /></tr></thead>
        <tbody>{r.topics.map((t) => <tr key={t.id} className={r.selected.some((x) => x.id === t.id) ? 'sel' : ''}><td>{t.title}</td><td><span className="num">{t.score.toFixed(2)}</span></td><td>{t.sources.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer">[{i + 1}] </a>)}</td><td>{r.selected.some((x) => x.id === t.id) && <span className="pill ok">picked</span>}</td></tr>)}</tbody></table></div>}
      {r.topics.length > 0 && <p className="small mute">Research cost: ${r.discoverUsd.toFixed(2)}{run.sample ? ' (sample)' : ''}</p>}
    </>)

  if (step === 1) return (
    <>
      <h3>Generate</h3>
      <p className="small mute">Writes a script for each chosen topic, then makes the voice, picks visuals and renders the video.</p>
      {r.shorts.length === 0 ? empty : r.shorts.map((s) => (
        <div key={s.id} className="sub">
          <div className="row subh"><b>{s.script?.title ?? s.topic.title}</b><span className="small mute">${s.costUsd.toFixed(2)} · attempt {s.attempts || 1} · {s.durationS ? `${s.durationS}s` : 'working'}</span></div>
          {s.script ? <>
            <Row k="Hook">{s.script.hook}</Row>
            <Row k={`Scenes (${s.script.beats.length})`}><ol style={{ margin: 0, paddingLeft: 18 }}>{s.script.beats.map((b, i) => <li key={i} className="small" style={{ padding: '2px 0' }}>{b.text.length > 90 ? b.text.slice(0, 90) + '…' : b.text} <span className="mute">· {b.visual.kind === 'ai' ? 'AI clip' : 'stock clip'}: {b.visual.query}</span></li>)}</ol></Row>
            <Row k="Call to action">{s.script.cta}</Row>
            <Row k="Hashtags">{chips(s.script.hashtags)}</Row></> : <p className="small mute">Script not written yet.</p>}
          {s.error && <p className="small" style={{ color: 'var(--bad)' }}>{s.error}</p>}
        </div>))}
    </>)

  if (step === 2) return (
    <>
      <h3>Checks</h3>
      <p className="small mute">Automatic quality and policy checks on each short. A short that fails is redone once, then marked needs attention.</p>
      {r.shorts.length === 0 ? empty : r.shorts.map((s) => (
        <div key={s.id} className="sub">
          <div className="row subh"><b>{s.script?.title ?? s.topic.title}</b><span className={'pill ' + (s.state === 'ready' ? 'ok' : s.state === 'needs_attention' ? 'bad' : '')}>{s.state.replace('_', ' ')}</span></div>
          {s.checks.length === 0 ? <p className="small mute">Not checked yet.</p> : s.checks.map((c) => (
            <Row key={c.check} k={c.check}><span className={'pill ' + (c.level === 'pass' ? 'ok' : c.level === 'warn' ? 'warn' : 'bad')}>{c.level}</span> <span className="small mute">{c.detail}</span></Row>))}
        </div>))}
    </>)

  return (
    <>
      <h3>Schedule (you)</h3>
      <p className="small mute">The only manual step. You choose which finished shorts to post and when.</p>
      <Link className="btn" href={`/accounts/${accountId}/shorts`}>Go to shorts →</Link>
    </>)
}
