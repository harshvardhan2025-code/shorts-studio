import type { RunView } from '../_lib/types'

export const STEPS = ['discover', 'generate', 'checks', 'schedule'] as const
export type Step = (typeof STEPS)[number]
const LABEL: Record<Step, string> = { discover: 'Discover', generate: 'Generate', checks: 'Checks', schedule: 'Schedule' }

/** The step a run is at now. */
export function currentStep(v: RunView): Step {
  // A test run has no schedule step: it ends at the checks, where the shorts are watched and downloaded.
  if (v.status !== 'running') return v.shorts.some((s) => s.shortId) ? (v.test ? 'checks' : 'schedule') : 'discover'
  if (!v.shorts.length) return 'discover'
  return v.shorts.some((s) => s.state === 'checking') ? 'checks' : 'generate'
}

/** Four steps in one rounded bar, as in the design. Each says its state in words; clickable only when `onPick` is given. */
export function Tracker({ view, shown, onPick }: { view: RunView; shown?: Step; onPick?: (s: Step) => void }) {
  const now = currentStep(view)
  const steps: readonly Step[] = view.test ? STEPS.filter((s) => s !== 'schedule') : STEPS
  const at = steps.indexOf(now)
  const running = view.status === 'running'
  return (
    <div className="flow" role="list" aria-label="Flow progress">
      {steps.map((s, i) => {
        const done = i < at
        const active = i === at
        const word = done ? 'Done' : active ? (running ? 'In progress' : view.status === 'failed' ? 'Stopped' : 'Your turn') : 'Up next'
        const body = (
          <>
            <span className="c" aria-hidden="true">
              {done ? <svg width="13" height="13" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg> : i + 1}
            </span>
            <span className="t"><b>{LABEL[s]}</b><small>{word}</small></span>
          </>)
        const cls = `stp ${done ? 'done' : active ? 'now' : 'next'}${(shown ?? now) === s && shown !== undefined && shown !== now ? ' viewing' : ''}`
        return (
          <span key={s} className="slot" role="listitem" aria-current={(shown ?? now) === s ? 'step' : undefined}>
            {i > 0 && <span className={`link ${i <= at ? 'on' : ''}`} aria-hidden="true" />}
            {onPick
              ? <button type="button" className={cls} onClick={() => onPick(s)}>{body}</button>
              : <span className={cls}>{body}</span>}
          </span>)
      })}
    </div>
  )
}
