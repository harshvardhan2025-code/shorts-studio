import { diskStorage, ffmpegAvailable, makeProviders, sampleRenderer } from '@shorts/providers'
import { runPipeline, type Profile, type RunResult } from '@shorts/pipeline'

export interface RunRecord {
  id: string
  accountId: string
  profile: Profile
  /** True when produced by the fake providers: placeholder content, not real trends or scripts. */
  sample: boolean
  status: 'running' | 'done' | 'failed'
  stage: string
  startedAt: string
  finishedAt?: string
  error?: string
  result: RunResult
}

// Runs live in memory (kept on globalThis so Next dev reloads don't lose them). Their *inputs* and the topics they
// used are persisted in Postgres; storing the generated shorts themselves comes with the worker (see docs/DEFERRED.md).
const g = globalThis as unknown as { __runs?: Map<string, RunRecord> }
const runs = (g.__runs ??= new Map<string, RunRecord>())

export const listRuns = (accountId?: string) =>
  [...runs.values()].filter((r) => !accountId || r.accountId === accountId).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
export const getRun = (id: string) => runs.get(id)
/** The run currently in progress for this account, if any. Only one at a time. */
export const activeRun = (accountId: string) => [...runs.values()].find((r) => r.accountId === accountId && r.status === 'running')

/** Turn a pipeline log line into one of the UI's stage names. */
export function stageOf(msg: string): string {
  // Choosing topics is automatic, so enrich, discover and select all show as Discover.
  if (msg === 'enrich' || msg === 'discover' || msg === 'select') return 'Discover'
  if (msg === 'done') return 'Done'
  return /check/.test(msg) ? 'Checks' : 'Generate'
}

export function startRun(a: { accountId: string; profile: Profile; n: number; recent: string[]; onDone: (r: RunResult, meta: { runId: string; sample: boolean }) => Promise<void> }): RunRecord {
  const id = `run-${Date.now().toString(36)}`
  const rec: RunRecord = {
    id, accountId: a.accountId, profile: a.profile, sample: (process.env.PROVIDERS ?? 'fake') !== 'real', status: 'running', stage: 'Discover', startedAt: new Date().toISOString(),
    result: { topics: [], selected: [], shorts: [], discoverUsd: 0 },
  }
  runs.set(id, rec)
  const mode = (process.env.PROVIDERS ?? 'fake') as 'fake' | 'real'
  // Fire and forget: the HTTP request returns immediately, the UI polls for progress.
  void (async () => {
    try {
      const providers = makeProviders(mode)
      // Sample mode still produces a real, playable placeholder mp4 when ffmpeg is installed.
      if (mode === 'fake' && (await ffmpegAvailable())) {
        providers.renderer = sampleRenderer
        providers.storage = { put: (key, body) => diskStorage.put(`${id}-${key}`, body) }
      }
      const result = await runPipeline(a.profile, providers, {
        n: a.n, capUsdPerShort: Number(process.env.MAX_USD_PER_SHORT ?? 1.2), recentFingerprints: a.recent,
        log: (m) => { rec.stage = stageOf(m) },
        onUpdate: (r) => { rec.result = r },
      })
      rec.result = result
      await a.onDone(result, { runId: id, sample: rec.sample })
      rec.status = 'done'; rec.stage = 'Done'
    } catch (e) {
      rec.status = 'failed'; rec.error = e instanceof Error ? e.message : String(e)
    }
    rec.finishedAt = new Date().toISOString()
  })()
  return rec
}
