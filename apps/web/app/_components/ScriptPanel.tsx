'use client'
import { useState } from 'react'
import { Dialog } from './ui'
import type { Script } from '../_lib/types'

export interface ScriptInfo { title: string; script: Script | null; durationS: number | null; language: string; status: string }

const asText = (s: Script) => [
  s.title, '', `Hook: ${s.hook}`,
  ...s.beats.map((b, i) => `Scene ${i + 1}: ${b.text}\n  Picture: ${b.visual.prompt ?? b.visual.query}`),
  '', `Ending: ${s.cta}`, '', `Caption: ${s.caption ?? s.description}`, s.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' '),
].join('\n')

/** The read-only script, scene by scene. Changing it is done by remaking the short with notes. */
export function ScriptPanel({ info, onClose }: { info: ScriptInfo | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const s = info?.script
  return (
    <Dialog open={!!info} onClose={() => { setCopied(false); onClose() }} title={info?.title ?? 'Script'} side>
      {info && (s ? (
        <>
          <p className="small mute">Basic · {info.durationS ? `${Math.round(info.durationS)} seconds` : 'length not known yet'} · {info.language} · {info.status}</p>
          <div className="sub"><div className="tiny mute">Hook</div><b>{s.hook}</b></div>
          {s.beats.map((b, i) => (
            <div key={i} className="sub">
              <div className="tiny mute">Scene {i + 1}</div>
              <div>{b.text}</div>
              <div className="small mute">Picture: {b.visual.prompt ?? b.visual.query}</div>
            </div>))}
          <div className="sub"><div className="tiny mute">Ending</div>{s.cta}</div>
          <div className="sub"><div className="tiny mute">Caption</div>{s.caption ?? s.description}<div className="small mute">{s.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}</div></div>
          <button type="button" className="btn secondary" onClick={() => void navigator.clipboard.writeText(asText(s)).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy script'}</button>
        </>
      ) : <p className="mute">The script is not written yet.</p>)}
    </Dialog>
  )
}
