import type { ReactNode } from 'react'
import type { RunView } from '../_lib/types'
import { RunSetup, type RunSetupProps } from './RunSetup'

/** The Input step: what the user set for this run, read-only, with a way to start a new run from the same values. */
export function InputStep({ inputs: i, setup, test = false }: { inputs: RunView['inputs']; setup?: RunSetupProps; test?: boolean }) {
  const dot = (k: string) => (i.changed.includes(k) ? <span className="inp-dot" title="Changed from the standard setting" aria-label="changed from the standard setting">●</span> : null)
  const none = <span className="mute">Not recorded</span>
  const fields: [string, string, ReactNode][] = [
    ['niche', 'Niche', i.niche || 'Whatever is trending'],
    ['language', 'Language', i.language],
    ['agentMode', 'Agent mode', i.mode ? (i.mode === 'auto' ? 'Auto' : 'Ask me') : none],
    ['n', 'Shorts', i.n === null ? none : `${i.n - (i.pro ?? 0)} Basic, ${i.pro ?? 0} Pro`],
    ['lengthS', 'Length', i.lengthS === null ? none : i.lengthS ? `About ${i.lengthS} s` : 'Automatic'],
    ['tone', 'Tone', i.tone || none],
    ['audience', 'Audience', i.audience || none],
    ['premiumVoice', 'Voices', i.premiumVoice === null ? none : i.premiumVoice ? 'Premium (ElevenLabs)' : 'Base voices'],
  ]
  return (
    <section className="card inp" aria-label="Your inputs">
      <h2>Your idea</h2>
      {i.idea ? <div className="sub inp-idea">{i.idea}</div> : <p className="small mute">{i.idea === null ? 'Not recorded for this run.' : 'No idea given: the agent looked for what is trending.'}</p>}
      <dl className="inp-grid">
        {fields.map(([k, label, value]) => (
          <div key={k}><dt className="small mute">{label}</dt><dd>{value} {dot(k)}</dd></div>
        ))}
      </dl>
      <div className="inp-foot">
        {setup && <RunSetup {...setup} test={test} preset={i.preset} label="Run again with these inputs" />}
        {i.changed.length > 0 && <span className="tiny mute"><span className="inp-dot" aria-hidden>●</span> changed from the standard setting</span>}
      </div>
    </section>
  )
}
