import type { RunView } from '../_lib/types'

export const STEPS = ['discover', 'generate', 'checks', 'schedule'] as const
export type Step = (typeof STEPS)[number]
const LABEL: Record<Step, string> = { discover: 'Discover', generate: 'Generate', checks: 'Checks', schedule: 'Schedule' }

/** The step a run is at now. */
export function currentStep(v: RunView): Step {
  if (v.status !== 'running') return v.shorts.some((s) => s.shortId) ? 'schedule' : 'discover'
  if (!v.shorts.length) return 'discover'
  return v.shorts.some((s) => s.state === 'checking') ? 'checks' : 'generate'
}

/** Four steps with their state in words. `shown` is the step on screen; links only when `onPick` is given. */
export function Tracker({ view, shown, onPick }: { view: RunView; shown?: Step; onPick?: (s: Step) => void }) {
  const now = currentStep(view)
  const at = STEPS.indexOf(now)
  return (
    <div className="tracker">
      {STEPS.map((s, i) => {
        const done = view.status === 'running' ? i < at : i < at
        const word = done ? 'Done' : i === at ? (view.status === 'running' ? 'In progress' : view.status === 'failed' ? 'Stopped' : 'Your turn') : 'Waiting'
        return (
          <a key={s} role={onPick ? 'button' : undefined} tabIndex={onPick ? 0 : undefined} className={done ? 'done' : ''} aria-current={(shown ?? now) === s ? 'step' : undefined}
            onClick={onPick ? () => onPick(s) : undefined} onKeyDown={onPick ? (e) => e.key === 'Enter' && onPick(s) : undefined} style={onPick ? { cursor: 'pointer' } : undefined}>
            <span className="c">{done ? '✓' : i + 1}</span>
            <span><b>{LABEL[s]}</b><small>{word}</small></span>
          </a>)
      })}
    </div>
  )
}
