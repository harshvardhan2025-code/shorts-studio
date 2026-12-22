/**
 * Which step a remake is on, for the pages that show "Being remade". Kept in this process's memory (on globalThis, so
 * Next dev reloads don't lose it), like a run's live progress: nothing is saved to the database. After a restart the
 * pages fall back to a plain "Being remade".
 */
const g = globalThis as unknown as { __remakeSteps?: Map<string, string> }
const steps = (g.__remakeSteps ??= new Map<string, string>())

/** The pipeline logs "<short> script", "<short> voice", "<short> visuals", "<short> render", "<short> check (attempt 1)". */
const WORDS: [RegExp, string][] = [
  [/\bscript ready\b/, 'making the voice'],
  [/\bscript\b/, 'writing the script'],
  [/\bvoice\b/, 'making the voice'],
  [/\bvisuals\b/, 'making the pictures'],
  [/\brender\b/, 'putting the video together'],
  [/\bcheck\b/, 'checking the video'],
]

export function noteRemakeStep(shortId: string, logLine: string): void {
  const hit = WORDS.find(([re]) => re.test(logLine))
  if (hit) steps.set(shortId, hit[1])
}
export const clearRemakeStep = (shortId: string): void => { steps.delete(shortId) }
export const remakeStepOf = (shortId: string): string | null => steps.get(shortId) ?? null
/** What the pages say for a short being remade. */
export const remakeLabel = (shortId: string): string => { const s = remakeStepOf(shortId); return s ? `Being remade: ${s}` : 'Being remade' }
