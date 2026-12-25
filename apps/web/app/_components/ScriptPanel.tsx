'use client'
import { useState } from 'react'
import { Dialog } from './ui'
import { copyText } from '../_lib/copy'
import type { Script } from '../_lib/types'

export interface ScriptInfo { title: string; script: Script | null; durationS: number | null; language: string; status: string; /** False while the script may still change (being written or remade). Default true. */ ready?: boolean }

/** When each scene plays, as "0–3.9 s", from the scene lengths the pipeline saved. Null for older scripts or a mismatch. */
export function sceneSpans(s: Pick<Script, 'beats' | 'sceneSeconds'>): string[] | null {
  const secs = s.sceneSeconds
  if (!secs || secs.length !== s.beats.length) return null
  const n = (x: number) => String(+x.toFixed(1))
  let at = 0
  return secs.map((d) => { const span = `${n(at)}–${n(at + d)} s`; at += d; return span })
}

const asText = (s: Script) => [
  s.title, '', `Hook: ${s.hook}`,
  ...s.beats.map((b, i) => `Scene ${i + 1}${sceneSpans(s) ? ` (${sceneSpans(s)![i]})` : ''}: ${b.text}\n  Picture: ${b.visual.prompt ?? b.visual.query}`),
  '', `Ending: ${s.cta}`, '', `Caption: ${s.caption ?? s.description}`, s.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' '),
].join('\n')

/** A script scene by scene: hook, each scene's spoken text and picture, ending, caption, and a copy button. */
export function ScriptBody({ script: s, ready = true }: { script: Script; /** False while it may still change: copying waits until it is final. */ ready?: boolean }) {
  const [copied, setCopied] = useState<'' | 'ok' | 'failed'>('')
  const spans = sceneSpans(s)
  return (
    <>
      <div className="sub"><div className="tiny mute">Hook{spans ? ` · opens scene 1, ${spans[0]}` : ''}</div><b>{s.hook}</b></div>
      {s.beats.map((b, i) => (
        <div key={i} className="sub">
          <div className="tiny mute">Scene {i + 1}{spans ? ` · ${spans[i]}` : ''}</div>
          <div>{b.text}</div>
          <div className="small mute">Picture: {b.visual.prompt ?? b.visual.query}</div>
        </div>))}
      <div className="sub"><div className="tiny mute">Ending</div>{s.cta}</div>
      <div className="sub"><div className="tiny mute">Caption</div>{s.caption ?? s.description}<div className="small mute">{s.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}</div></div>
      <div className="line" style={{ gap: 10 }}>
        <button type="button" className="btn secondary" disabled={!ready} onClick={() => void copyText(asText(s)).then((ok) => setCopied(ok ? 'ok' : 'failed'))}>{copied === 'ok' ? 'Copied' : 'Copy script'}</button>
        {!ready && <span className="small mute">Available when the script is final</span>}
        {copied === 'failed' && <span className="small" role="alert" style={{ color: 'var(--bad)' }}>Could not copy. Select the text and copy it by hand.</span>}
      </div>
    </>
  )
}

/** The read-only script, scene by scene. Changing it is done by remaking the short with notes. */
export function ScriptPanel({ info, onClose }: { info: ScriptInfo | null; onClose: () => void }) {
  const s = info?.script
  return (
    <Dialog open={!!info} onClose={onClose} title={info?.title ?? 'Script'} side>
      {info && (s ? (
        <>
          <p className="small mute">Basic · {info.durationS ? `${Math.round(info.durationS)} seconds` : 'length not known yet'} · {info.language} · {info.status}</p>
          <ScriptBody key={info.title} script={s} ready={info.ready ?? true} />
        </>
      ) : <p className="mute">The script is not written yet.</p>)}
    </Dialog>
  )
}
