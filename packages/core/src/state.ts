export type ShortState =
  | 'queued' | 'scripting' | 'voicing' | 'visuals' | 'rendering' | 'checking'
  | 'ready' | 'needs_attention' | 'scheduled' | 'publishing' | 'published' | 'failed' | 'discarded'

export type RedoStep = 'scripting' | 'voicing' | 'visuals'

export type ShortEvent =
  | { type: 'step_ok' }
  | { type: 'checks_pass' }
  | { type: 'checks_fail'; redo: RedoStep }
  | { type: 'retries_used' }
  | { type: 'schedule' }
  | { type: 'publish_start' }
  | { type: 'publish_ok' }
  | { type: 'discard' }

const NEXT: Partial<Record<ShortState, ShortState>> = {
  queued: 'scripting', scripting: 'voicing', voicing: 'visuals', visuals: 'rendering', rendering: 'checking',
}
export const MAX_ATTEMPTS = 2

/** attempts = how many times this short has been checked, including the check that just ran. */
export function nextState(state: ShortState, ev: ShortEvent, attempts = 0): ShortState {
  if (ev.type === 'retries_used') return 'failed'
  if (ev.type === 'discard') return state === 'ready' || state === 'needs_attention' ? 'discarded' : state
  if (ev.type === 'step_ok') return NEXT[state] ?? state
  if (state === 'checking') {
    if (ev.type === 'checks_pass') return 'ready'
    if (ev.type === 'checks_fail') return attempts < MAX_ATTEMPTS ? ev.redo : 'needs_attention'
  }
  if (state === 'ready' && ev.type === 'schedule') return 'scheduled'
  if (state === 'scheduled' && ev.type === 'publish_start') return 'publishing'
  if (state === 'publishing' && ev.type === 'publish_ok') return 'published'
  return state
}
