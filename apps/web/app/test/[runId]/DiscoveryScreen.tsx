'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, Spin } from '../../_components/ui'
import { InputStep } from '../../_components/InputStep'
import { etaWords } from '@shorts/core/eta'
import { fmt, plural, type RunView, type TopicCard } from '../../_lib/types'
import { HUMAN_MODE } from '@shorts/core/flags'

type Phase = 'done' | 'running' | 'waiting' | 'queued'
interface Row { key: string; label: string; detail?: string; /** One of the research agent's searches, drawn under its step. */ tool?: boolean; phase: Phase; at?: string; /** Seconds left, for a step still to run. */ eta?: number }

/** What each pipeline step is called on the screen. Steps not listed (enrich, discover) are not shown. */
const LABEL: Record<string, string> = {
  popular: 'Most viewed Shorts in India',
  terms: 'Choosing search terms',
  search: 'Searching YouTube Shorts, last 14 days',
  names: 'Names that repeat across videos',
  trends: 'Google Trends, India',
  group: 'Grouping videos into topics',
  study: 'Studying the story structure',
  select: 'Ranking and choosing topics',
  review: 'Your choice',
  widen: 'Searching again: shorter terms, a month back',
  news: 'Google News, last 14 days',
  research: 'Researching your idea',
  tool: 'Search',
  verify: 'Checking every fact against its source',
}
/** The steps a run goes through, in order, so the ones not reached yet show as queued. */
const EXPECTED = ['terms', 'search', 'names', 'trends', 'news', 'group', 'select', 'review']
/** Once the idea is being researched, these come next instead. */
const RESEARCH_NEXT = ['verify', 'select', 'review']
const VIEWS = ['Overview', 'Evidence', 'Why now'] as const

const seconds = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function rowsOf(view: RunView): Row[] {
  const d = view.discovery!
  const seen: Row[] = []
  const counts: Record<string, number> = {}
  const finished = view.status !== 'running'
  d.steps.filter((s) => LABEL[s.key]).forEach((s, i, all) => {
    counts[s.key] = (counts[s.key] ?? 0) + 1
    const last = i === all.length - 1
    // A research search is logged as "tool::Google News “query”::16 headlines": the search is the label, what it found the detail.
    const [what, found] = s.key === 'tool' ? (s.detail ?? '').split('::') : [undefined, s.detail]
    const label = s.key === 'tool' ? what || 'Search' : s.key === 'search' && counts[s.key] > 1 ? 'Searching again for the repeating names' : LABEL[s.key]!
    const phase: Phase = s.key === 'review' && d.awaiting ? 'waiting' : last && !finished && !(s.key === 'review' && !d.awaiting) ? 'running' : 'done'
    seen.push({ key: s.key + counts[s.key], detail: found, tool: s.key === 'tool', eta: phase === 'running' ? d.eta?.left[s.key] : undefined, label: s.key === 'review' && !d.awaiting ? (d.mode === 'auto' ? 'Agent chose the topics' : 'You chose the topics') : label, phase, at: s.at })
  })
  // A search row is logged when its results are in: while the run goes on after it, the agent is reading them, not searching.
  const last = seen.at(-1)
  if (last?.tool && last.phase === 'running') {
    Object.assign(last, { phase: 'done', eta: undefined })
    seen.push({ key: 'reading', label: 'Reading what it found', phase: 'running', eta: d.eta?.left.tool, tool: true })
  }
  const reached = new Set(d.steps.map((s) => s.key))
  // Open mode starts from the most viewed Shorts and has no separate first term search.
  const upcoming = finished ? [] : (reached.has('research') ? RESEARCH_NEXT : EXPECTED).filter((k) => !reached.has(k) && !(k === 'review' && d.mode === 'auto'))
  return [...seen, ...upcoming.map((k): Row => ({ key: k, label: LABEL[k]!, phase: 'queued', eta: d.eta?.left[k] }))]
}

function whyNow(t: TopicCard, research: RunView['research']): string[] {
  const lines: string[] = []
  if (t.basis === 'idea') {
    const newest = (t.articles ?? []).map((a) => a.date).filter(Boolean).sort().at(-1)
    lines.push(research?.reason === 'offIdea' ? 'It comes from your idea. The trending Shorts found were about other things, so the agent researched your idea itself.' : 'It comes from your idea. No trending Shorts were found for it, so it has no view numbers.')
    if (research?.latest) lines.push(`The newest event the agent found: ${research.latest.what} (${research.latest.source}, ${research.latest.date}).`)
    if (newest) lines.push(`Its newest source is from ${newest}.`)
    lines.push('Every fact was checked in code: it cites a source the search really returned, and each of its numbers appears in that source. The script may state only these facts.')
    if (t.fitReason) lines.push(t.fitReason)
    return lines
  }
  if (t.headlines?.[0]) lines.push(`In the news: ${t.headlines[0].title} (${t.headlines[0].site}${t.headlines[0].date ? `, ${t.headlines[0].date}` : ''})`)
  if (t.stats) {
    lines.push(`${plural(t.stats.channels, 'channel')} made Shorts on this subject recently`)
    if (t.stats.freshDays !== null) lines.push(t.stats.freshDays < 1 ? 'The newest one is from today' : `The newest one is ${Math.round(t.stats.freshDays)} ${Math.round(t.stats.freshDays) === 1 ? 'day' : 'days'} old`)
    if (t.stats.views30 > 0) lines.push(`${fmt(t.stats.views30)} views in the last 30 days across those videos`)
  }
  if (t.tags.includes('Rising')) lines.push('The subject is rising on Google Trends India')
  if (t.fitReason) lines.push(t.fitReason)
  return lines.length ? lines : ['No evidence was recorded for this topic.']
}

/** `embedded`: shown inside the run screen, which already follows the run; this screen then only draws what it is given. */
export function DiscoveryScreen({ initial, embedded = false }: { initial: RunView; embedded?: boolean }) {
  const router = useRouter()
  const [own, setView] = useState(initial)
  const view = embedded ? initial : own
  const [at, setAt] = useState(0)
  const [tab, setTab] = useState(0)
  const [picked, setPicked] = useState<string[] | null>(null)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [showInput, setShowInput] = useState(false)
  const handedOver = useRef(false)

  // Follow the run. When it moves past discovery the page swaps to the run screen.
  useEffect(() => {
    if (embedded) return
    const t = setInterval(async () => {
      const r = await fetch(`/api/test-runs/${initial.id}`, { cache: 'no-store' }).then((x) => (x.ok ? (x.json() as Promise<RunView>) : null)).catch(() => null)
      if (!r) return
      setView(r)
      const past = r.status !== 'running' || (!r.discovery?.awaiting && r.shorts.some((s) => s.state !== 'queued' && s.state !== 'not_made'))
      if (past && !handedOver.current) { handedOver.current = true; router.refresh() }
    }, 2000)
    return () => clearInterval(t)
  }, [initial.id, router, embedded])

  const d = view.discovery!
  const rows = useMemo(() => rowsOf(view), [view])
  /** The research agent's searches so far, for the right panel while it works. */
  const searches = (view.discovery?.steps ?? []).filter((s) => s.key === 'tool').map((s) => { const [what, found] = (s.detail ?? '').split('::'); return { what: what ?? 'Search', found: found ?? '' } })
  const topics = view.topics
  const max = d.brief.n
  const ticked = picked ?? topics.filter((t) => t.picked).map((t) => t.id)
  const waiting = d.awaiting && !sent
  const t = topics[Math.min(at, Math.max(0, topics.length - 1))]
  const elapsed = clock(seconds(view.startedAt, d.steps.at(-1)?.at ?? view.startedAt))

  function toggle(id: string) {
    if (!waiting) return
    const on = ticked.includes(id)
    if (!on && ticked.length >= max) { setError(`This run makes up to ${plural(max, 'short')}. Untick one first.`); return }
    setError(''); setPicked(on ? ticked.filter((x) => x !== id) : [...ticked, id])
  }
  async function setMode(mode: 'auto' | 'ask') {
    setView({ ...view, discovery: { ...d, mode } })
    await api('POST', `/api/test-runs/${view.id}/decision`, { mode })
  }
  async function moveOn() {
    setSent(true); setError('')
    const r = await api('POST', `/api/test-runs/${view.id}/decision`, { topicIds: ticked })
    if (!r.ok) { setSent(false); setError(String(r.data.error ?? 'Could not continue.')) }
  }

  return (
    <div className="dsc">
      <div className="dsc-top">
        <nav className="dsc-pipe" aria-label="Pipeline">{!embedded && <><button type="button" className={showInput ? 'on' : ''} aria-pressed={showInput} onClick={() => setShowInput(true)}>Input</button><span aria-hidden>›</span></>}<button type="button" className={showInput ? '' : 'on'} aria-pressed={!showInput} onClick={() => setShowInput(false)}>Discovery</button><span aria-hidden>›</span><span>Script</span><span aria-hidden>›</span><span>Video</span><span aria-hidden>›</span><span>Publish</span></nav>
        {HUMAN_MODE && <div className="dsc-mode">
          <span className="tiny mute">Agent mode</span>
          <div className="seg" role="group" aria-label="Agent mode for this run">
            <button type="button" aria-pressed={d.mode === 'auto'} onClick={() => setMode('auto')}>Auto</button>
            <button type="button" aria-pressed={d.mode === 'ask'} onClick={() => setMode('ask')}>Ask me</button>
          </div>
          <span className="tiny mute">{d.mode === 'auto' ? 'Runs start to finish with no questions' : 'Pauses when the topics are found'}</span>
        </div>}
      </div>

      {showInput && !embedded ? <InputStep inputs={view.inputs} /> : <>
      <div className="dsc-brief">
        <span className="pill plain">{d.brief.niche || 'Whatever is trending'}</span>
        <span className="pill plain">{d.brief.language}</span>
        <span className="pill plain">{plural(d.brief.n, 'short')}</span>
        {d.brief.pro > 0 && <span className="pill plain">{d.brief.pro} Pro</span>}
        <span className="mute tiny dsc-time">Elapsed {elapsed}{!waiting && !topics.length && d.eta?.total ? ` · ${etaWords(d.eta.total)} left` : ''}</span>
      </div>
      {d.brief.idea && <div className="dsc-idea sub"><div className="tiny mute">Your idea</div><p>{d.brief.idea}</p></div>}

      <div className="dsc-grid">
        <section className="card dsc-left" aria-label="Agent at work">
          <h2><span className="dsc-pulse" aria-hidden />Agent at work</h2>
          <p className="small mute">{topics.length ? 'Topics are ready' : 'Finding what is trending'}{d.brief.niche ? ` in ${d.brief.niche}` : ''}</p>
          <ol className="dsc-steps">
            {rows.map((r) => (
              <li key={r.key} className={`${r.phase}${r.tool ? ' tool' : ''}`}>
                <span className="dsc-ic" aria-label={r.phase}>{r.phase === 'running' ? <Spin on /> : r.phase === 'done' ? (r.tool ? '' : '✓') : r.phase === 'waiting' ? 'II' : ''}</span>
                <span>{r.label}{r.detail && <span className="tiny mute dsc-det">{r.detail}</span>}</span>
                <span className="tiny mute num">{r.eta ? etaWords(r.eta) : r.at ? clock(seconds(view.startedAt, r.at)) : ''}</span>
              </li>
            ))}
          </ol>
          {view.notice && <div className="sub dsc-notice" role="status"><span className="dsc-eb">{view.research?.reason === 'offIdea' ? 'Trending topics did not match your idea' : 'Nothing trending for your idea'}</span><p>{view.notice}</p>
            {view.research?.latest && <p className="tiny"><b>Latest found:</b> {view.research.latest.what} · {view.research.latest.source}, {view.research.latest.date}</p>}</div>}
          {waiting && (
            <div className="dsc-ask sub">
              <div className="tiny dsc-eb">Your input</div>
              <p><b>The topics are ready.</b> Tick the ones to make (up to {max}), change nothing, or let the agent keep its choice.</p>
              <div className="btns">
                <button type="button" className="btn" disabled={!ticked.length} onClick={moveOn}>Move to generation →</button>
                <button type="button" className="btn secondary" onClick={() => setMode('auto')}>Let the agent decide</button>
              </div>
            </div>
          )}
          {error && <p className="small" style={{ color: 'var(--bad)' }} role="alert">{error}</p>}
          {sent && <p className="small mute"><Spin on /> Starting generation…</p>}
          <p className="tiny mute dsc-foot">{d.mode === 'auto' ? 'Auto: no questions, the agent decides' : 'Ask me: the agent waits for you after the topics'}</p>
        </section>

        <section className="card dsc-right" aria-label="Discovered topics">
          {!t ? (
            <>
              {searches.length || d.steps.some((s) => s.key === 'research') ? <>
                <h2>Researching your idea</h2>
                <p className="small mute">{d.steps.find((s) => s.key === 'research')?.detail ?? 'Nothing trending matched your idea'}, so the agent is searching Google News for what happened and when, and the web for facts. Topics appear here once every fact is checked against its source.</p>
                {searches.length > 0 && <ul className="dsc-list">{searches.map((s, i) => <li key={i}><b>{s.what}</b><span className="tiny mute">{s.found}</span></li>)}</ul>}
                <div className="dsc-skel" aria-hidden><i /><i /></div>
              </> : <>
                <h2>What the agent finds</h2>
                <p className="small mute">Topics appear here as soon as they are ranked. Each one shows the videos and trends it came from.</p>
                <div className="dsc-skel" aria-hidden><i /><i /><i /></div>
              </>}
            </>
          ) : (
            <>
              <div className="dsc-head">
                <h2>Discovered topics</h2>
                <span className="pill">{at + 1} of {topics.length}</span>
                <span style={{ flex: 1 }} />
                <div className="seg" role="tablist" aria-label="View">
                  {VIEWS.map((v, i) => <button key={v} type="button" role="tab" aria-selected={tab === i} aria-pressed={tab === i} onClick={() => setTab(i)}>{v}</button>)}
                </div>
              </div>
              <div className="dsc-stage">
                <button type="button" className="dsc-nav l" aria-label="Previous view" onClick={() => setTab((tab + 2) % 3)}>‹</button>
                <div className="dsc-topic">
                  <div className="dsc-tags">
                    {t.tags.map((x) => <span key={x} className={x === 'From your idea' ? 'pill idea' : 'pill sky'}>{x}</span>)}
                    {t.stats && <span className={`pill ${t.stats.channels >= 3 ? 'ok' : t.stats.channels === 2 ? 'warn' : 'plain'}`}>{t.stats.channels >= 3 ? 'High' : t.stats.channels === 2 ? 'Medium' : 'Low'} confidence</span>}
                    <span style={{ flex: 1 }} />
                    <label className="dsc-use"><input type="checkbox" checked={ticked.includes(t.id)} disabled={!waiting} onChange={() => toggle(t.id)} /> {waiting ? 'Use this topic' : ticked.includes(t.id) ? 'Picked' : 'Not picked'}</label>
                  </div>
                  <h3>{t.title}</h3>
                  {tab === 0 && <><div className="dsc-sec"><span>Angle</span><p>{t.angle}</p></div><div className="sub dsc-hook"><span className="tiny mute">Opening hook</span><p>“{t.hook}”</p></div>
                    {t.basis === 'idea' && !!t.facts?.length && <div className="dsc-sec"><span>Facts, checked against their sources</span><ul className="dsc-list">{t.facts.map((f) => <li key={f.text}>{f.text}<span className="tiny mute">{f.sources.map((id) => t.articles?.find((a) => a.id === id)).filter(Boolean).map((a) => `${a!.site}${a!.date ? `, ${a!.date}` : ''}`).join(' · ')}</span></li>)}</ul></div>}</>}
                  {tab === 1 && t.basis === 'idea' && (
                    <div className="dsc-sec"><span>Sources the agent used</span>
                      {t.articles?.length ? <ul className="dsc-list">{t.articles.map((a) => <li key={a.url}><a href={a.url} target="_blank" rel="noreferrer"><b>{a.title}</b> <span aria-hidden>↗</span></a><span className="tiny mute">{a.from === 'news' ? 'Google News' : 'Web'} · {a.site} · {a.date ?? 'no date, may be old'}</span></li>)}</ul> : <p className="mute">No sources were recorded for this topic.</p>}
                    </div>
                  )}
                  {tab === 1 && t.basis !== 'idea' && (
                    <><div className="dsc-sec"><span>Videos the agent used</span>
                      {t.evidence.length ? <ul className="dsc-list">{t.evidence.slice(0, 6).map((e) => <li key={e.videoId}><a href={`https://www.youtube.com/shorts/${e.videoId}`} target="_blank" rel="noreferrer"><b>{e.title}</b> <span aria-hidden>↗</span></a><span className="tiny mute">{e.channel} · {fmt(e.views)} views · {e.ageDays < 1 ? 'today' : `${Math.round(e.ageDays)} d ago`}</span></li>)}</ul> : <p className="mute">No videos were recorded for this topic.</p>}
                    </div>
                    {!!t.headlines?.length && <div className="dsc-sec"><span>In the news</span><ul className="dsc-list">{t.headlines.slice(0, 4).map((h) => <li key={h.url}><a href={h.url} target="_blank" rel="noreferrer"><b>{h.title}</b> <span aria-hidden>↗</span></a><span className="tiny mute">Google News · {h.site}{h.date ? ` · ${h.date}` : ''}</span></li>)}</ul></div>}</>
                  )}
                  {tab === 2 && <div className="dsc-sec"><span>{t.basis === 'idea' ? 'Why this topic' : 'Why now'}</span><ul className="dsc-list">{whyNow(t, view.research).map((x) => <li key={x}>{x}</li>)}</ul></div>}
                </div>
                <button type="button" className="dsc-nav r" aria-label="Next view" onClick={() => setTab((tab + 1) % 3)}>›</button>
                <button type="button" className="dsc-nav u" aria-label="Previous topic" onClick={() => setAt((at + topics.length - 1) % topics.length)}>˄</button>
                <button type="button" className="dsc-nav d" aria-label="Next topic" onClick={() => setAt((at + 1) % topics.length)}>˅</button>
              </div>
              <div className="dsc-strip">
                {topics.map((x, i) => (
                  <button key={x.id} type="button" className={`dsc-mini${i === at ? ' on' : ''}`} onClick={() => setAt(i)}>
                    <span className="tiny">{x.tags[0] ?? 'Topic'}{ticked.includes(x.id) ? ' ✓' : ''}</span>
                    <span className="small">{x.title}</span>
                  </button>
                ))}
              </div>
              <div className="dsc-bar sub">
                <b>{plural(ticked.length, 'topic')} {waiting ? 'selected' : 'chosen'}</b>
                <span className="mute small">{waiting ? `up to ${max}` : d.mode === 'auto' ? 'Auto: moving to generation' : 'Moving to generation'}</span>
              </div>
            </>
          )}
        </section>
      </div>
      </>}
    </div>
  )
}
