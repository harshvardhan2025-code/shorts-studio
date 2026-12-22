import { remakeStepOf } from './remake-progress'
import { getRunRow, getTestRunRow, listRunSummaries, listShorts, listTestRunSummaries, listTestShorts, sharedDb } from '@shorts/db'
import type { RunResult, Short } from '@shorts/pipeline'
import { costOf, testKey } from './runner'
import { INTERRUPTED, activeRun, getRun, listRuns } from './store'
import type { RunLine, RunShort, RunView, TopicCard } from '@/app/_lib/types'

export interface RunBase {
  id: string; number: number; status: 'running' | 'done' | 'failed'; startedAt: string; error: string | null; sample: boolean; shortCount: number; readyCount: number
}

/** Whose runs: a channel (its account id), or a user's test runs (no channel). */
export type Owner = string | { userId: string }
const liveKey = (o: Owner) => (typeof o === 'string' ? o : testKey(o.userId))

/** Every run of a channel (or of a user's test runs), newest first, numbered from the first one. Live runs come from memory, the rest from the database. */
export async function allRuns(owner: Owner): Promise<RunBase[]> {
  const live: Omit<RunBase, 'number'>[] = listRuns(liveKey(owner)).map((r) => ({
    id: r.id, status: r.status, startedAt: r.startedAt, error: r.error ?? r.result.stopped ?? null, sample: r.sample,
    shortCount: r.result.shorts.length, readyCount: r.result.shorts.filter((s) => s.state === 'ready').length,
  }))
  const seen = new Set(live.map((r) => r.id))
  const saved: Omit<RunBase, 'number'>[] = (typeof owner === 'string' ? await listRunSummaries(sharedDb(), owner, 1000) : await listTestRunSummaries(sharedDb(), owner.userId, 1000)).filter((r) => !seen.has(r.id)).map((r) => ({
    // A saved run still marked running, but not in memory, was cut off.
    id: r.id, status: r.status === 'running' ? 'failed' : (r.status as 'done' | 'failed'), startedAt: r.startedAt.toISOString(),
    error: r.status === 'running' ? INTERRUPTED : r.error, sample: r.sample, shortCount: r.shortCount, readyCount: r.readyCount,
  }))
  const all = [...live, ...saved].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  return all.map((r, i) => ({ ...r, number: all.length - i }))
}

/** The run list with each run's state in words. */
export async function runLines(owner: Owner, shorts: { runId: string; status: string }[]): Promise<RunLine[]> {
  return (await allRuns(owner)).map((r) => {
    const mine = shorts.filter((s) => s.runId === r.id)
    const [label, tone]: [string, RunLine['tone']] =
      r.status === 'running' ? ['Running', 'sky']
      : mine.some((s) => s.status === 'attention' || s.status === 'failed') ? ['Needs attention', 'warn']
      : mine.some((s) => s.status === 'ready') ? ['Ready to schedule', '']
      : mine.some((s) => s.status === 'scheduled') ? ['Scheduled', 'ok']
      : mine.some((s) => s.status === 'published') ? ['Published', 'ok']
      : r.status === 'failed' || r.shortCount === 0 ? ['Stopped', 'bad']
      : ['Finished', 'plain']
    return { id: r.id, number: r.number, startedAt: r.startedAt, shortCount: r.shortCount, sample: r.sample, label, tone }
  })
}

function topicCards(result: RunResult): TopicCard[] {
  const picked = new Set(result.selected.map((t) => t.title))
  return result.topics.map((t) => {
    const insight = result.research?.topics.find((x) => x.title === t.title)
    const recent = insight?.evidence.filter((e) => e.ageDays <= 30) ?? []
    return {
      id: t.id, title: t.title, angle: t.angle, hook: t.hook, picked: picked.has(t.title), score: t.score, sources: t.sources,
      tags: insight ? [...(insight.timely ? ['Rising'] : []), insight.fit === 'high' ? 'Matches niche' : null, insight.kind === 'meme' ? 'Meme' : null, insight.kind === 'music' ? 'Music' : null, insight.aiMade ? 'AI-made trend' : null, insight.evidence.some((e) => e.ageDays <= 1.5) ? 'Rising today' : null].filter((x): x is string => !!x) : [],
      stats: insight ? {
        views30: recent.reduce((a, e) => a + e.views, 0), channels: insight.channels, fit: insight.fit,
        freshDays: insight.evidence.length ? Math.min(...insight.evidence.map((e) => e.ageDays)) : null,
      } : null,
      fitReason: insight?.fitReason ?? null, evidence: insight?.evidence ?? [],
    }
  })
}

/** One run as the run screens show it. Undefined when it is not one of this channel's (or this user's test) runs. */
export async function runView(owner: Owner, runId: string): Promise<RunView | undefined> {
  const db = sharedDb()
  const live = getRun(runId)
  if (live && live.accountId !== liveKey(owner)) return undefined
  const row = live ? undefined : typeof owner === 'string' ? await getRunRow(db, owner, runId) : await getTestRunRow(db, owner.userId, runId)
  if (!live && !row) return undefined
  const result = (live?.result ?? row!.result) as RunResult
  const status: RunView['status'] = live ? live.status : row!.status === 'running' ? 'failed' : (row!.status as 'done' | 'failed')
  const [all, stored] = await Promise.all([allRuns(owner), typeof owner === 'string' ? listShorts(db, owner, { runId }) : listTestShorts(db, owner.userId, { runId })])
  const planned = live?.planned ?? result.selected.length
  const running = status === 'running'

  const made: Short[] = result.shorts
  const titles = [...result.selected.map((t) => t.title), ...made.map((s) => s.topic.title), ...stored.map((s) => s.topicTitle)]
  const shorts: RunShort[] = [...new Set(titles)].map((topicTitle) => {
    const r = made.find((s) => s.topic.title === topicTitle)
    const s = stored.find((x) => x.topicTitle === topicTitle)
    const state = s?.state ?? r?.state ?? (running ? 'queued' : 'not_made')
    return {
      topicTitle, shortId: s?.id ?? null, title: s?.title ?? r?.script?.title ?? topicTitle, state,
      script: ((s?.script ?? r?.script) as RunShort['script']) ?? null,
      durationS: s?.durationS ?? r?.durationS ?? null, checks: (s?.checks ?? r?.checks ?? []) as RunShort['checks'],
      step: state === 'remaking' && s ? remakeStepOf(s.id) : null,
      error: s?.error ?? r?.error ?? null, language: (live?.profile.language ?? (row?.profile as { language?: string } | undefined)?.language) === 'hi' ? 'Hindi' : 'English',
    }
  })
  const finished = shorts.filter((s) => ['ready', 'needs_attention', 'failed'].includes(s.state)).length
  return {
    id: runId, accountId: typeof owner === 'string' ? owner : '', test: typeof owner !== 'string', number: all.find((r) => r.id === runId)?.number ?? all.length, status, sample: live?.sample ?? row!.sample,
    basic: live?.media === 'basic' || (!!row && !row.sample),
    startedAt: live?.startedAt ?? row!.startedAt.toISOString(),
    error: live ? live.error ?? null : row!.status === 'running' ? INTERRUPTED : row!.error,
    stopped: result.stopped ?? null, stoppedKind: result.stoppedKind ?? null, planned,
    costUsd: costOf(result), topics: topicCards(result), shorts,
    minutesLeft: running ? Math.max(1, (planned - finished) * (live?.media === 'basic' ? 2 : 1)) : null,
    otherRuns: all.map((r) => ({ id: r.id, number: r.number })),
  }
}

export const runningRunId = (accountId: string): string | null => activeRun(accountId)?.id ?? null
