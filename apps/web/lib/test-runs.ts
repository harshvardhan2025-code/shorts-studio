import { existsSync } from 'node:fs'
import { creditBalance, isPaidUser, listTestRunSummaries, listTestShorts, sharedDb } from '@shorts/db'
import type { RunSetupProps } from '@/app/_components/RunSetup'
import type { LibItem } from '@/app/_lib/types'
import { testExploreOn } from './explore'
import { videoPath } from './publish'
import { allRuns } from './runs'
import { activeRun } from './store'
import { testKey } from './runner'
import { basicEstimateUsd, basicWrapper, proAvailable, proEstimateUsd } from './video'

/** What the "Start a test run" dialog needs to show the cost before anything starts. */
export async function testSetup(uid: string): Promise<RunSetupProps> {
  const basic = !!(await basicWrapper(testExploreOn()))
  const paid = await isPaidUser(sharedDb(), uid)
  return {
    accountId: '', test: true, defaultN: 3, balance: (await creditBalance(sharedDb(), uid)) / 1e6,
    perShort: basic ? basicEstimateUsd() : 0, paid, perPro: paid && basic && proAvailable() ? proEstimateUsd() : 0, runningId: activeRun(testKey(uid))?.id ?? null,
  }
}

/** Every test short of the user as the short screens show it (same shape as a channel's, with no post and no channel). */
export async function testLibrary(uid: string): Promise<LibItem[]> {
  const [rows, runs] = await Promise.all([listTestShorts(sharedDb(), uid), allRuns({ userId: uid })])
  const runNo = new Map(runs.map((r) => [r.id, r.number]))
  return rows.map((s): LibItem => {
    const [status, label, tone]: [LibItem['status'], string, LibItem['tone']] =
      s.state === 'remaking' ? ['remaking', 'Being remade', '']
      : s.state === 'failed' ? ['failed', 'Could not be made', 'bad']
      : s.state !== 'ready' ? ['attention', 'Needs attention', 'warn']
      : ['ready', 'Checks passed', '']
    return {
      id: s.id, accountId: '', runId: s.runId, runNumber: runNo.get(s.runId) ?? null, sample: s.sample,
      title: s.title, topicTitle: s.topicTitle, hook: s.hook, description: s.description, hashtags: s.hashtags,
      script: (s.script as LibItem['script']) ?? null, durationS: s.durationS, aiGenerated: s.aiGenerated,
      checks: s.checks as LibItem['checks'], error: s.error, createdAt: s.createdAt.toISOString(),
      videoFile: s.videoFile && existsSync(videoPath(s.videoFile)) ? s.videoFile : null,
      status, label, tone, post: null, suggested: null,
    }
  })
}

/** The user's newest test run, so the home page can link back to it. */
export async function lastTestRunId(uid: string): Promise<string | null> {
  const live = activeRun(testKey(uid))
  if (live) return live.id
  return (await listTestRunSummaries(sharedDb(), uid, 1))[0]?.id ?? null
}
