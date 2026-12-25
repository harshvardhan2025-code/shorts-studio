import { diskStorage, ffmpegAvailable, makeProviders, sampleRenderer } from '@shorts/providers'
import { runPipeline, type Profile, type RunResult } from '@shorts/pipeline'
import type { Providers } from '@shorts/providers'
import { limitRenders } from './render-limit'
import type { ShortSettings } from '@shorts/core'
import type { Script, Topic } from '@shorts/core'
import { concurrency, shortCapUsd } from './video'

export interface RunRecord {
  id: string
  accountId: string
  profile: Profile
  /** How many shorts were asked for. */
  planned: number
  /** What the user chose for this run (already applied to `profile`). */
  settings?: ShortSettings
  /** True when produced by the fake providers: placeholder content, not real trends or scripts. */
  sample: boolean
  /** 'basic' when shorts are real Basic videos (voice + pictures + captions); 'sample' for placeholder videos. */
  media: 'basic' | 'sample'
  status: 'running' | 'done' | 'failed'
  stage: string
  /** `auto` runs on its own; `ask` waits for the user once the topics are found. Can be switched while the run works. */
  mode: AgentMode
  /** Set while the run waits for the user to change the topics or move on. */
  awaiting?: 'topics'
  /** Each discovery step as it started, for the screen's step list. */
  /** The pipeline's log so far. A line `key::detail` keeps its detail (a research search and what it found). */
  steps: { key: string; at: string; detail?: string }[]
  /** Set when the user pressed Stop: the run stops at the next step. */
  stopRequested?: boolean
  startedAt: string
  finishedAt?: string
  error?: string
  result: RunResult
}

export type AgentMode = 'auto' | 'ask'

// Live progress is read from memory (kept on globalThis so Next dev reloads don't lose it). The run and its finished
// shorts are also saved to Postgres at every step, so a restart loses only the step in flight.
const g = globalThis as unknown as { __runs?: Map<string, RunRecord> }
const runs = (g.__runs ??= new Map<string, RunRecord>())

/** A run waiting for the user: resolved with the ids of the topics to make, or `null` for the default choice. */
const waiting = ((globalThis as unknown as { __waiting?: Map<string, (ids: string[] | null) => void> }).__waiting ??= new Map())
/** A forgotten run must not wait for ever (it blocks the next test run). It stops, having spent only on discovery. */
export const DECISION_TIMEOUT_MS = 30 * 60_000

/** Switch a live run between Auto and Ask. Switching to Auto while it waits continues with the topics it chose. */
export function setRunMode(id: string, mode: AgentMode): boolean {
  const rec = runs.get(id)
  if (!rec || rec.status !== 'running') return false
  rec.mode = mode
  if (mode === 'auto') waiting.get(id)?.(null)
  return true
}

/** The user pressed Stop. The run stops at its next step; a run waiting for topics stops now. False when it is not running. */
export function stopRun(id: string): boolean {
  const rec = runs.get(id)
  if (!rec || rec.status !== 'running') return false
  rec.stopRequested = true
  waiting.get(id)?.([])
  return true
}

/** The user's answer when a run waits after discovery: the topics to make (ids from the run's topic list). Returns false when the run is not waiting. */
export function decideRun(id: string, topicIds: string[]): boolean {
  const resolve = waiting.get(id)
  if (!resolve) return false
  resolve(topicIds)
  return true
}

export const INTERRUPTED = 'The server stopped before this run finished. What had been saved is shown.'

export const listRuns = (accountId?: string) =>
  [...runs.values()].filter((r) => !accountId || r.accountId === accountId).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
export const getRun = (id: string) => runs.get(id)
/** The run currently in progress for this account, if any. Only one at a time. */
export const activeRun = (accountId: string) => [...runs.values()].find((r) => r.accountId === accountId && r.status === 'running')

/** Turn a pipeline log line into one of the UI's stage names. */
export function stageOf(msg: string): string {
  // Choosing topics is automatic, so enrich, discover and select all show as Discover.
  if (['enrich', 'discover', 'select', 'review', 'popular', 'terms', 'search', 'widen', 'research', 'tool', 'verify', 'news', 'names', 'trends', 'group', 'study'].includes(msg)) return 'Discover'
  if (msg === 'done') return 'Done'
  return /check/.test(msg) ? 'Checks' : 'Generate'
}

export function startRun(a: { mode?: AgentMode; timeoutMs?: number; accountId: string; profile: Profile; n: number; recent: string[]; onDone: (r: RunResult, meta: { runId: string; sample: boolean }) => Promise<void>
  /** Saves progress so far. Called at the start and at every step, one call at a time. */
  onCheckpoint?: (rec: RunRecord) => Promise<void>; onFinish?: (rec: RunRecord) => Promise<void>
  /** Swaps in real providers for some steps (Explore). */
  wrap?: (base: Providers, log: (m: string) => void) => Providers
  /** Swaps in Basic video (voice, pictures, assembly). Applied after `wrap`. */
  media?: (base: Providers) => Providers
  /** The user's own voice is on: where to use it (empty = every narrated scene). */
  myVoice?: { where: string }
  /** Asked before each short; a returned reason stops the run (e.g. not enough credits). */
  beforeShort?: (isPro: boolean) => Promise<string | undefined>
  /** How many shorts are Pro. */
  pro?: number
  settings?: ShortSettings
  /** Continue a run the user stopped, under the same id: its start time, steps and result so far, and what is left to make. */
  resume?: { id: string; startedAt: string; steps: { key: string; at: string }[]; result: RunResult; topics: Topic[]; scripts: Record<string, Script> } }): RunRecord {
  const id = a.resume?.id ?? `run-${Date.now().toString(36)}`
  const rec: RunRecord = {
    id, accountId: a.accountId, profile: a.profile, planned: a.resume ? a.resume.result.shorts.filter((s) => s.state !== 'failed').length + a.resume.topics.length : a.n,
    settings: a.settings, sample: !a.wrap && !a.media, media: a.media ? 'basic' : 'sample',
    status: 'running', stage: a.resume ? 'Generate' : 'Discover', startedAt: a.resume?.startedAt ?? new Date().toISOString(), mode: a.mode ?? 'auto',
    steps: a.resume ? [...a.resume.steps, { key: 'continue', at: new Date().toISOString() }] : [],
    result: a.resume ? a.resume.result : { topics: [], selected: [], shorts: [], discoverUsd: 0 },
  }
  runs.set(id, rec)
  const note = (m: string) => {
    const [key, ...rest] = m.split('::')
    rec.stage = stageOf(key!)
    rec.steps.push({ key: key!, at: new Date().toISOString(), ...(rest.length ? { detail: rest.join('::') } : {}) })
  }
  // Chained so a slow save can never land after a newer one. A failed save is retried by the next step.
  let saving: Promise<unknown> = Promise.resolve()
  const checkpoint = () => {
    const snapshot = { ...rec }
    saving = saving.then(() => a.onCheckpoint?.(snapshot)).catch((e) => console.error('could not save run progress', e))
  }
  checkpoint()
  // Fire and forget: the HTTP request returns immediately, the UI polls for progress.
  void (async () => {
    try {
      const providers = makeProviders()
      // The base still produces a real, playable placeholder mp4 when ffmpeg is installed; Basic video replaces it.
      if (await ffmpegAvailable()) {
        providers.renderer = sampleRenderer
        providers.storage = { put: (key, body) => diskStorage.put(`${id}-${key}`, body) }
      }
      const explored = a.wrap ? a.wrap(providers, note) : providers
      const active = limitRenders(a.media ? a.media(explored) : explored)
      const result = await runPipeline(a.profile, active, {
        n: a.n, settings: a.settings, myVoice: a.myVoice, concurrency: concurrency(), requireAll: true, capUsdPerShort: shortCapUsd((a.pro ?? 0) > 0), pro: a.pro, recentFingerprints: a.recent, beforeShort: a.beforeShort,
        log: note,
        shouldStop: () => !!rec.stopRequested,
        resume: a.resume ? { result: a.resume.result, topics: a.resume.topics, scripts: a.resume.scripts } : undefined,
        afterTopics: async ({ topics, selected }) => {
          if (rec.mode === 'auto') return selected
          rec.awaiting = 'topics'
          let timer: ReturnType<typeof setTimeout> | undefined
          const ids = await new Promise<string[] | null>((resolve) => {
            waiting.set(id, resolve)
            timer = setTimeout(() => resolve([]), a.timeoutMs ?? DECISION_TIMEOUT_MS)
          })
          clearTimeout(timer); waiting.delete(id); rec.awaiting = undefined
          if (ids === null) return selected
          const byId = new Map(topics.map((t) => [t.id, t] as const))
          const chosen = ids.map((x) => byId.get(x)).filter((t): t is Topic => !!t)
          rec.planned = chosen.length
          return chosen
        },
        onUpdate: (r) => { rec.result = r; checkpoint() },
      })
      rec.result = result
      await saving
      await a.onDone(result, { runId: id, sample: rec.sample })
      rec.status = 'done'; rec.stage = 'Done'
    } catch (e) {
      rec.status = 'failed'; rec.error = e instanceof Error ? e.message : String(e)
    }
    rec.finishedAt = new Date().toISOString()
    await saving
    // Save the finished run (done or failed) so the run history survives restarts. Never lets a save error hide the result.
    try { await a.onFinish?.(rec) } catch (e) { console.error('could not save run history', e) }
  })()
  return rec
}
