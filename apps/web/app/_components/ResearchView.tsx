import type { ResearchReport } from '@shorts/core'

const n = (v: number) => v.toLocaleString('en-IN')
const TONE = { High: 'ok', Medium: '', Low: 'warn' }

/** The Discover step of a run that used Explore: what was searched, each topic, why it suits, and the evidence. */
export function ResearchView({ report, picked }: { report: ResearchReport; picked: string[] }) {
  return (
    <>
      <p className="small mute">
        Searched for {report.terms.join(', ')}{report.names.length ? `, then for names found in the titles: ${report.names.join(', ')}` : ''}. {report.videoCount} recent Shorts looked at.
      </p>
      {report.notes.map((note) => <p key={note} className="small" style={{ color: 'var(--warn)' }}>{note}</p>)}
      {report.topics.map((t) => (
        <div key={t.title} className="sub">
          <div className="row subh">
            <b>{t.title}</b>
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {picked.includes(t.title) && <span className="pill ok">picked</span>}
              <span className={'pill ' + TONE[t.confidence]}>{t.confidence} confidence</span>
              {t.kind === 'meme' && <span className="pill warn">meme / comedy</span>}
              {t.timely && <span className="pill">timely: {t.timely}</span>}
            </span>
          </div>
          <p style={{ margin: '4px 0' }}>{t.angle}</p>
          <p className="small mute" style={{ margin: '4px 0' }}>
            Why it suits you: {t.fitReason} (fit {t.fit}). Posted by {t.channels} {t.channels === 1 ? 'channel' : 'channels'} in the last 14 days.
          </p>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {t.evidence.slice(0, 5).map((e) => (
              <li key={e.videoId}>
                <a href={`https://www.youtube.com/watch?v=${e.videoId}`} target="_blank" rel="noreferrer">{e.title}</a>
                <span className="mute"> · {e.channel} · {n(e.views)} views{e.subs === null ? '' : `, ${n(e.subs)} subscribers`} · {e.ageDays} days old</span>
              </li>))}
          </ul>
        </div>))}
      {report.pattern && (
        <div className="sub">
          <div className="row subh"><b>Story pattern used for the scripts</b><span className="small mute">from {report.samples.length} sample videos</span></div>
          <p className="small" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{report.pattern}</p>
        </div>)}
    </>)
}
