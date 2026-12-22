import { diskStorage, ffmpegAvailable, makeProviders, sampleRenderer } from '@shorts/providers'
import { runPipeline, type Profile, type RunResult } from '@shorts/pipeline'
import type { Providers } from '@shorts/providers'
import { limitRenders } from './render-limit'
import { shortCapUsd } from './video'

export interface RunRecord {
  id: string
  accountId: string
  profile: Profile
  /** How many shorts were asked for. */
  planned: number
  /** True when produced by the fake providers: placeholder content, not real trends or scripts. */
  sample: boolean
  /** 'basic' when shorts are real Basic videos (voice + pictures + captions); 'sample' for placeholder videos. */
  media: 'basic' | 'sample'
  status: 'running' | 'done' | 'failed'
  stage: string
  startedAt: string
  finishedAt?: string
  error?: string
  result: RunResult
}

// Live progress is read from memory (kept on globalThis so Next dev reloads don't lose it). The run and its finished
// shorts are also saved to Postgres at every step, so a restart loses only the step in flight.
const g = globalThis as unknown as { __runs?: Map<string, RunRecord> }
const runs = (g.__runs ??= new Map<string, RunRecord>())

export const INTERRUPTED = 'The server stopped before this run finished. What had been saved is shown.'

export const listRuns = (accountId?: string) =>
  [...runs.values()].filter((r) => !accountId || r.accountId === accountId).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
export const getRun = (id: string) => runs.get(id)
/** The run currently in progress for this account, if any. Only one at a time. */
export const activeRun = (accountId: string) => [...runs.values()].find((r) => r.accountId === accountId && r.status === 'running')

/** Turn a pipeline log line into one of the UI's stage names. */
export function stageOf(msg: string): string {
  // Choosing topics is automatic, so enrich, discover and select all show as Discover.
  if (['enrich', 'discover', 'select', 'popular', 'terms', 'search', 'names', 'trends', 'group', 'study'].includes(msg)) return 'Discover'
  if (msg === 'done') return 'Done'
  return /check/.test(msg) ? 'Checks' : 'Generate'
}

export function startRun(a: { accountId: string; profile: Profile; n: number; recent: string[]; onDone: (r: RunResult, meta: { runId: string; sample: boolean }) => Promise<void>
  /** Saves progress so far. Called at the start and at every step, one call at a time. */
  onCheckpoint?: (rec: RunRecord) => Promise<void>; onFinish?: (rec: RunRecord) => Promise<void>
  /** Swaps in real providers for some steps (Explore). */
  wrap?: (base: Providers, log: (m: string) => void) => Providers
  /** Swaps in Basic video (voice, pictures, assembly). Applied after `wrap`. */
  media?: (base: Providers) => Providers
  /** Asked before each short; a returned reason stops the run (e.g. not enough credits). */
  beforeShort?: (isPro: boolean) => Promise<string | undefined>
  /** How many shorts are Pro. */
  pro?: number }): RunRecord {
  const id = `run-${Date.now().toString(36)}`
  const rec: RunRecord = {
    id, accountId: a.accountId, profile: a.profile, planned: a.n, sample: !a.wrap && !a.media, media: a.media ? 'basic' : 'sample',
    status: 'running', stage: 'Discover', startedAt: new Date().toISOString(),
    result: { topics: [], selected: [], shorts: [], discoverUsd: 0 },
  }
  runs.set(id, rec)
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
      const explored = a.wrap ? a.wrap(providers, (m) => { rec.stage = stageOf(m) }) : providers
      const active = limitRenders(a.media ? a.media(explored) : explored)
      const result = await runPipeline(a.profile, active, {
        n: a.n, requireAll: true, capUsdPerShort: shortCapUsd((a.pro ?? 0) > 0), pro: a.pro, recentFingerprints: a.recent, beforeShort: a.beforeShort,
        log: (m) => { rec.stage = stageOf(m) },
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
