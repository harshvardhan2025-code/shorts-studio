import { creditBalance, getTestRunRow, listTestRunSummaries, listTestShorts, sharedDb } from '@shorts/db'
import type { RunSetupProps } from '@/app/_components/RunSetup'
import { testExploreOn } from './explore'
import { activeRun, getRun } from './store'
import { testKey } from './runner'
import { basicEstimateUsd, basicWrapper, proAvailable, proEstimateUsd } from './video'

/** What the "Start a test run" dialog needs to show the cost before anything starts. */
export async function testSetup(uid: string): Promise<RunSetupProps> {
  const basic = !!(await basicWrapper(testExploreOn()))
  return {
    accountId: '', test: true, defaultN: 3, balance: (await creditBalance(sharedDb(), uid)) / 1e6,
    perShort: basic ? basicEstimateUsd() : 0, perPro: basic && proAvailable() ? proEstimateUsd() : 0, runningId: activeRun(testKey(uid))?.id ?? null,
  }
}

export interface TestShortView { id: string; title: string; topic: string; ready: boolean; file?: string; durationS?: number }
export interface TestRunView {
  id: string; status: 'running' | 'done' | 'failed'; stage: string; planned: number; error?: string; stopped?: string
  shorts: TestShortView[]
}

/** One test run for the user: the live run while it works, the saved one after a restart. Undefined if it is not theirs. */
export async function testRunView(uid: string, runId: string): Promise<TestRunView | undefined> {
  const live = getRun(runId)
  if (live) {
    if (live.accountId !== testKey(uid)) return undefined
    return {
      id: live.id, status: live.status, stage: live.stage, planned: live.planned, error: live.error, stopped: live.result.stopped,
      shorts: live.result.shorts.map((s) => ({
        id: s.id, title: s.script?.title ?? s.topic.title, topic: s.topic.title, ready: s.state === 'ready',
        file: s.videoKey && ['ready', 'needs_attention'].includes(s.state) ? `${live.id}-${s.videoKey}` : undefined, durationS: s.durationS,
      })),
    }
  }
  const db = sharedDb()
  const row = await getTestRunRow(db, uid, runId)
  if (!row) return undefined
  const shorts = await listTestShorts(db, uid, { runId })
  const result = row.result as { stopped?: string; shorts?: unknown[] }
  return {
    id: row.id, status: row.status === 'failed' ? 'failed' : 'done', stage: 'Done', planned: shorts.length, error: row.error ?? undefined, stopped: result.stopped,
    shorts: shorts.map((s) => ({ id: s.id, title: s.title, topic: s.topicTitle, ready: s.state === 'ready', file: s.videoFile ?? undefined, durationS: s.durationS ?? undefined })),
  }
}

/** The user's newest test run, so the home page can link back to it. */
export async function lastTestRunId(uid: string): Promise<string | null> {
  const live = activeRun(testKey(uid))
  if (live) return live.id
  return (await listTestRunSummaries(sharedDb(), uid, 1))[0]?.id ?? null
}
