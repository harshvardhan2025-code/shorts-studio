/**
 * How long each step of a run usually takes, so every step can show an ETA.
 *
 * The numbers are typical, not measured per step: the totals follow the measured ones in `estimate.ts` (a Basic short
 * about 2 minutes, a Pro short about 5, a clip 40 to 90 s) and are split across the steps by judgement. `paceOf` corrects
 * them from the steps of the same run that already finished, so a slow day gives longer ETAs from then on.
 */
export const DISCOVERY_SECONDS: Record<string, number> = {
  enrich: 4, popular: 6, terms: 5, search: 8, names: 6, trends: 3, group: 15, study: 10, select: 1, review: 0,
  // Google News headlines for the topic step.
  news: 6,
  // Only when nothing trending matched the idea: wider searches, then the research agent (each search is a `tool` row) and the fact check.
  widen: 10, research: 10, tool: 8, verify: 12,
}

/** The steps of one short, in order, with their typical length. Pro spends its time waiting for the video clips. */
export const SHORT_STEPS = ['scripting', 'voicing', 'visuals', 'rendering', 'checking'] as const
export type ShortStep = (typeof SHORT_STEPS)[number]
export const shortSeconds = (pro: boolean): Record<ShortStep, number> =>
  ({ scripting: 30, voicing: 20, visuals: pro ? 200 : 25, rendering: 20, checking: 10 })

/** A log entry: the step it names started at `at` (ISO). The entry after it says when that step ended. */
export interface StepMark { key: string; at: string }

/** How much slower (above 1) or faster (below 1) this run is than the typical numbers, from the steps already finished. */
export function paceOf(done: { expected: number; actual: number }[]): number {
  const expected = done.reduce((a, d) => a + d.expected, 0)
  if (expected < 10) return 1
  const ratio = done.reduce((a, d) => a + d.actual, 0) / expected
  return Math.min(3, Math.max(0.5, ratio))
}

/** Seconds left in a step that started `elapsed` seconds ago and usually takes `typical`: never below a few seconds while it runs. */
export const leftIn = (typical: number, elapsed: number, pace = 1): number => Math.max(3, Math.round(typical * pace - elapsed))

/** Discovery: the ETA in seconds of each step in `order`, given the steps logged so far. Finished steps are 0. */
export function discoveryEta(order: string[], steps: StepMark[], now: number): { left: Record<string, number>; total: number; pace: number } {
  const t = (m: StepMark) => Date.parse(m.at)
  const done = steps.slice(0, -1).flatMap((m, i) => (DISCOVERY_SECONDS[m.key] === undefined ? [] : [{
    expected: DISCOVERY_SECONDS[m.key]!, actual: (t(steps[i + 1]!) - t(m)) / 1000,
  }]))
  const pace = paceOf(done)
  const current = steps.at(-1)
  const left: Record<string, number> = {}
  const seen = new Set(steps.map((s) => s.key))
  for (const k of order) {
    if (current && k === current.key) left[k] = leftIn(DISCOVERY_SECONDS[k] ?? 0, (now - t(current)) / 1000, pace)
    else left[k] = seen.has(k) ? 0 : Math.round((DISCOVERY_SECONDS[k] ?? 0) * pace)
  }
  return { left, total: Object.values(left).reduce((a, b) => a + b, 0), pace }
}

/** One short: seconds left in its current step and in the whole short. `since` is when the current step started (ISO). */
export function shortEta(pro: boolean, step: string, since: string | null, now: number, pace = 1): { step: number; total: number } | null {
  const i = SHORT_STEPS.indexOf(step as ShortStep)
  if (i < 0) return null
  const typical = shortSeconds(pro)
  const here = leftIn(typical[SHORT_STEPS[i]!], since ? (now - Date.parse(since)) / 1000 : 0, pace)
  const after = SHORT_STEPS.slice(i + 1).reduce((a, k) => a + Math.round(typical[k] * pace), 0)
  return { step: here, total: here + after }
}

/** "about 20 s", "about 2 min": what the screens show. */
export function etaWords(seconds: number): string {
  if (seconds < 45) return `about ${Math.max(5, Math.round(seconds / 5) * 5)} s`
  return `about ${Math.max(1, Math.round(seconds / 60))} min`
}
