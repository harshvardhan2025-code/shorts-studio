'use client'
import { useState } from 'react'
import { etaWords } from '@shorts/core/eta'
import type { RunShort, RunView } from '../_lib/types'
import { ScriptBody } from './ScriptPanel'
import { Spin } from './ui'

/** The script is final once the short has moved on from writing it (a remake writes a new one). */
const scriptFinal = (s: RunShort) => !['queued', 'scripting', 'remaking'].includes(s.state)

type Phase = 'done' | 'running' | 'queued' | 'failed'
const FINISHED = ['ready', 'needs_attention', 'failed', 'not_made']
const ORDER = ['scripting', 'voicing', 'visuals', 'rendering', 'checking']
const VIEWS = ['Script', 'Video'] as const

const seconds = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** The steps one short goes through, with how long each took or how long it should still take. */
function rowsOf(s: RunShort, running: boolean): { key: string; label: string; phase: Phase; time: string }[] {
  const labels: Record<string, string> = {
    scripting: 'Writing the script', voicing: 'Recording the voices', visuals: s.pro ? 'Making a video clip per scene' : 'Drawing a picture per scene',
    rendering: 'Putting the video together', checking: 'Checking length, audio and captions',
  }
  // A short being remade reports its own progress in words.
  if (s.state === 'remaking') return [{ key: 'remake', label: s.step ? `Being remade: ${s.step}` : 'Being remade', phase: 'running', time: '' }]
  const at = ORDER.indexOf(s.state)
  const finished = FINISHED.includes(s.state)
  return ORDER.map((k, i) => {
    const mark = s.marks?.find((m) => m.step === k)
    const next = s.marks?.find((m) => m.step === ORDER[i + 1])
    let phase: Phase = 'queued'
    if (finished) phase = mark ? (s.state === 'failed' && !next ? 'failed' : 'done') : 'queued'
    else if (i < at) phase = 'done'
    else if (i === at) phase = running ? 'running' : 'failed'
    const time = phase === 'done' && mark && next ? clock(seconds(mark.at, next.at))
      : phase === 'running' && s.eta ? etaWords(s.eta.step) : ''
    return { key: k, label: labels[k]!, phase, time }
  })
}

const STATE: Record<string, string> = {
  queued: 'Waiting its turn', scripting: 'Writing', voicing: 'Voicing', visuals: 'Visuals', rendering: 'Assembling', checking: 'Checking',
  ready: 'Ready', needs_attention: 'Needs attention', failed: 'Could not be made', not_made: 'Not made', remaking: 'Being remade',
}

/**
 * The Generate step in the same two panels as discovery: the selected short's steps on the left, what it has produced so far on
 * the right (its script, then its video). ˄ ˅ move between shorts, ‹ › between script and video.
 */
export function GenerationScreen({ view, videos, onRetry, retrying }: {
  view: RunView
  /** Short id to its video file, for the shorts that have one. */
  videos: Map<string, string>
  onRetry?: (shortId: string) => void
  retrying?: string | null
}) {
  const [at, setAt] = useState(0)
  const [tab, setTab] = useState(0)
  const running = view.status === 'running'
  const shorts = view.shorts
  if (!shorts.length) return <div className="empty"><h3>{running ? 'Waiting for topics' : 'No shorts were made'}</h3></div>
  const s = shorts[Math.min(at, shorts.length - 1)]!
  const rows = rowsOf(s, running)
  const file = s.shortId ? videos.get(s.shortId) : undefined
  const go = (i: number) => { setAt((i + shorts.length) % shorts.length) }

  return (
    <div className="dsc gen">
      <div className="dsc-grid">
        <section className="card dsc-left" aria-label="Making this short">
          <h2>{((running && !FINISHED.includes(s.state)) || s.state === 'remaking') && <span className="dsc-pulse" aria-hidden />}Making short {at + 1} of {shorts.length}</h2>
          <p className="small mute">{s.title}{running && s.eta ? ` · ${etaWords(s.eta.total)} left` : ''}</p>
          <ol className="dsc-steps">
            {rows.map((r) => (
              <li key={r.key} className={r.phase === 'failed' ? 'waiting' : r.phase}>
                <span className="dsc-ic" aria-label={r.phase}>{r.phase === 'running' ? <Spin on /> : r.phase === 'done' ? '✓' : r.phase === 'failed' ? '!' : ''}</span>
                <span>{r.label}</span>
                <span className="tiny mute num">{r.time}</span>
              </li>
            ))}
          </ol>
          {s.error && s.state === 'failed' && <p className="small" style={{ color: 'var(--bad)', marginTop: 12 }}>{s.error}</p>}
          {!running && s.state === 'failed' && s.shortId && onRetry && (
            <button type="button" className="btn sm" style={{ marginTop: 12 }} disabled={retrying === s.shortId} onClick={() => onRetry(s.shortId!)}>{retrying === s.shortId ? 'Starting…' : 'Try again'}</button>)}
          {shorts.length > 1 && (
            <ul className="gen-list">
              {shorts.map((x, i) => (
                <li key={x.topicTitle}><button type="button" className={i === at ? 'on' : ''} onClick={() => setAt(i)}>
                  <span className="small">{x.title}</span><span className="tiny mute">{STATE[x.state] ?? x.state}{x.pro ? ' · Pro' : ''}</span>
                </button></li>))}
            </ul>)}
        </section>

        <section className="card dsc-right" aria-label="What this short has so far">
          <div className="dsc-head">
            <h2>Short {at + 1}</h2>
            <span className="pill">{STATE[s.state] ?? s.state}</span>
            {s.durationS ? <span className="pill plain">{Math.round(s.durationS)} s</span> : null}
            {s.script?.targetS ? <span className="pill plain" title={`The topic didn't fit the length you picked as full sentences, so the script was made ${s.script.targetS} s long`}>Lengthened to {s.script.targetS} s</span> : null}
            <span style={{ flex: 1 }} />
            <div className="seg" role="tablist" aria-label="View">
              {VIEWS.map((v, i) => <button key={v} type="button" role="tab" aria-selected={tab === i} aria-pressed={tab === i} onClick={() => setTab(i)}>{v}</button>)}
            </div>
          </div>
          <div className="dsc-stage">
            <button type="button" className="dsc-nav l" aria-label="Previous view" onClick={() => setTab((tab + 1) % 2)}>‹</button>
            <div className="dsc-topic">
              <h3>{s.script?.title ?? s.title}</h3>
              {tab === 0 && (s.script ? (
                <div className="stack">
                  {/* The same scene-by-scene layout as the script panel: hook, each scene with its picture, ending, caption. */}
                  <ScriptBody key={s.topicTitle} script={s.script} ready={scriptFinal(s)} />
                </div>
              ) : <Waiting text={running ? 'The script appears here as soon as it is written.' : 'This short has no script.'} />)}
              {tab === 1 && (s.state === 'remaking' ? <Waiting text="The new video appears here when the remake is done." /> : file
                ? <video className="gen-video" src={`/api/videos/${file}`} controls playsInline preload="metadata" />
                : <Waiting text={running ? 'The video appears here when it is put together and checked.' : 'This short has no video.'} />)}
            </div>
            <button type="button" className="dsc-nav r" aria-label="Next view" onClick={() => setTab((tab + 1) % 2)}>›</button>
            {shorts.length > 1 && <>
              <button type="button" className="dsc-nav u" aria-label="Previous short" onClick={() => go(at - 1)}>˄</button>
              <button type="button" className="dsc-nav d" aria-label="Next short" onClick={() => go(at + 1)}>˅</button>
            </>}
          </div>
        </section>
      </div>
    </div>
  )
}

function Waiting({ text }: { text: string }) {
  return <><p className="small mute">{text}</p><div className="dsc-skel" aria-hidden><i /><i /></div></>
}
