import { remakeStepOf } from './remake-progress'
import { getRunRow, getTestRunRow, listRunSummaries, listShorts, listTestRunSummaries, listTestShorts, sharedDb } from '@shorts/db'
import type { RunResult, Short } from '@shorts/pipeline'
import { costOf, testKey } from './runner'
import { INTERRUPTED, activeRun, getRun, listRuns } from './store'
import type { RunLine, RunShort, RunView, TopicCard } from '@/app/_lib/types'
import { ShortSettingsSchema, discoveryEta, paceOf, shortEta, shortSeconds, type ShortSettings, type ShortStep, type TopicKind } from '@shorts/core'
import type { RunInputs } from '@/app/_lib/types'

/** The format of a topic, as a tag on its card. */
const KIND_TAG: Partial<Record<TopicKind, string>> = { news: 'News', explainer: 'Explainer', tips: 'Tips', review: 'Review', story: 'Story', meme: 'Comedy', music: 'Music' }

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
    if (insight?.basis === 'idea') {
      return {
        id: t.id, title: t.title, angle: t.angle, hook: t.hook, picked: picked.has(t.title), score: t.score, sources: t.sources,
        tags: ['From your idea', KIND_TAG[insight.kind] ?? null].filter((x): x is string => !!x), stats: null, fitReason: insight.fitReason, evidence: [],
        basis: 'idea' as const, articles: (insight.articles ?? []).map((a) => ({ id: a.id, title: a.title, site: a.site, url: a.url, date: a.date, from: a.from ?? 'web' })),
        facts: insight.facts ?? [],
      }
    }
    return {
      id: t.id, title: t.title, angle: t.angle, hook: t.hook, picked: picked.has(t.title), score: t.score, sources: t.sources,
      tags: insight ? [...(insight.timely ? ['Rising'] : []), insight.fit === 'high' ? 'Matches niche' : null, KIND_TAG[insight.kind] ?? null, insight.aiMade ? 'AI-made trend' : null, insight.evidence.some((e) => e.ageDays <= 1.5) ? 'Rising today' : null].filter((x): x is string => !!x) : [],
      stats: insight ? {
        views30: recent.reduce((a, e) => a + e.views, 0), channels: insight.channels, fit: insight.fit,
        freshDays: insight.evidence.length ? Math.min(...insight.evidence.map((e) => e.ageDays)) : null,
      } : null,
      fitReason: insight?.fitReason ?? null, evidence: insight?.evidence ?? [],
      ...(insight?.headlines?.length ? { headlines: insight.headlines.map((h) => ({ title: h.title, site: h.site, url: h.url, date: h.date })) } : {}),
    }
  })
}

/** Discovery's steps in the order the screen lists them. */
const DISCOVERY_ORDER = ['enrich', 'popular', 'terms', 'search', 'names', 'trends', 'news', 'group', 'study', 'select']
/** The steps still to come change once the run widens its search or starts researching the idea. */
const orderFor = (steps: { key: string }[]) => {
  const has = (k: string) => steps.some((s) => s.key === k)
  if (has('research')) return has('group') ? ['enrich', 'popular', 'terms', 'search', 'names', 'trends', 'news', 'group', 'research', 'tool', 'verify', 'study', 'select'] : ['enrich', 'popular', 'terms', 'search', 'widen', 'research', 'tool', 'verify', 'select']
  return has('widen') ? ['enrich', 'popular', 'terms', 'search', 'widen', ...DISCOVERY_ORDER.slice(4)] : DISCOVERY_ORDER
}

/** The steps of one short as the pipeline logged them (`<short id> script`, `... voice`, ...), first time each. */
function marksOf(steps: { key: string; at: string }[], id: string): { step: string; at: string }[] {
  const word: Record<string, string> = { script: 'scripting', voice: 'voicing', visuals: 'visuals', render: 'rendering', check: 'checking' }
  const out: { step: string; at: string }[] = []
  for (const m of steps) {
    if (!m.key.startsWith(id + ' ')) continue
    const step = word[m.key.slice(id.length + 1).split(' ')[0]!]
    if (step && !out.some((o) => o.step === step)) out.push({ step, at: m.at })
  }
  return out
}

/** Seconds left for one short of a live run, from when its current step was logged (`<short id> <step>`). The pace comes from the steps it has finished. */
function liveShortEta(steps: { key: string; at: string }[], id: string, pro: boolean, state: string): { step: number; total: number } | null {
  const own = steps.filter((m) => m.key.startsWith(id + ' '))
  const typical = shortSeconds(pro)
  const word = (m: { key: string }) => ({ script: 'scripting', voice: 'voicing', visuals: 'visuals', render: 'rendering' } as Record<string, string>)[m.key.slice(id.length + 1).split(' ')[0]!]
  const done = own.slice(0, -1).map((m, i) => ({ step: word(m), actual: (Date.parse(own[i + 1]!.at) - Date.parse(m.at)) / 1000 }))
    .filter((d): d is { step: ShortStep; actual: number } => !!d.step).map((d) => ({ expected: typical[d.step], actual: d.actual }))
  const current = [...own].reverse().find((m) => word(m) === state)
  return shortEta(pro, state, current?.at ?? null, Date.now(), paceOf(done))
}

const STANDARD = ShortSettingsSchema.parse({})
const LANGUAGE = (l: unknown) => (l === 'hi' ? 'Hindi' : 'English')

/** The Input step. A run saved before inputs were kept has only its profile: the rest is shown as not recorded. */
function inputsOf(settings: ShortSettings | null | undefined, profile: Record<string, unknown>): RunInputs {
  const str = (v: unknown, d: string) => (typeof v === 'string' && v.trim() ? v : d)
  if (!settings) {
    return {
      complete: false, niche: str(profile.niche, ''), language: LANGUAGE(profile.language), tone: str(profile.tone, ''), audience: str(profile.audience, ''),
      idea: null, n: null, pro: null, mode: null, premiumVoice: null, lengthS: null, changed: [],
      preset: { niche: str(profile.niche, ''), language: profile.language === 'hi' ? 'hi' : 'en' },
    }
  }
  const keys = ['n', 'pro', 'niche', 'language', 'premiumVoice', 'idea', 'agentMode', 'lengthS', 'tone', 'audience'] as const
  return {
    complete: true, niche: settings.niche || str(profile.niche, ''), language: LANGUAGE(settings.language), tone: settings.tone, audience: settings.audience,
    idea: settings.idea, n: settings.n, pro: settings.pro, mode: settings.agentMode, premiumVoice: settings.premiumVoice, lengthS: settings.lengthS ?? 0,
    changed: keys.filter((k) => settings[k] !== STANDARD[k]),
    preset: { n: settings.n, pro: settings.pro, niche: settings.niche || str(profile.niche, ''), language: settings.language, idea: settings.idea, premiumVoice: settings.premiumVoice, lengthS: settings.lengthS ?? 0 },
  }
}

/** One run as the run screens show it. Undefined when it is not one of this channel's (or this user's test) runs. */
export async function runView(owner: Owner, runId: string): Promise<RunView | undefined> {
  const db = sharedDb()
  const live = getRun(runId)
  if (live && live.accountId !== liveKey(owner)) return undefined
  const row = live ? undefined : typeof owner === 'string' ? await getRunRow(db, owner, runId) : await getTestRunRow(db, owner.userId, runId)
  if (!live && !row) return undefined
  const result = (live?.result ?? row!.result) as RunResult
  // Saved with the run since 23 Dec 2026; older rows have none.
  const saved = live ? undefined : (row!.result as { inputs?: { settings: ShortSettings | null; steps: { key: string; at: string }[] } }).inputs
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
      eta: live && r ? liveShortEta(live.steps, r.id, !!r.pro, state) : null,
      marks: r ? marksOf(live?.steps ?? saved?.steps ?? [], r.id) : [], pro: !!r?.pro,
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
    notice: result.research?.ideaResearch?.notice ?? null,
    research: result.research?.ideaResearch ? { reason: result.research.ideaResearch.reason ?? 'none', latest: result.research.ideaResearch.latest ?? null, checked: result.research.ideaResearch.checked ?? null, sources: result.research.ideaResearch.articles } : null,
    discovery: live ? {
      mode: live.mode, awaiting: live.awaiting === 'topics', steps: live.steps,
      eta: (({ left, total }) => ({ left, total }))(discoveryEta(orderFor(live.steps), live.steps, Date.now())),
      brief: { niche: live.settings?.niche ?? '', language: live.settings?.language === 'hi' ? 'Hindi' : 'English', idea: live.settings?.idea ?? '', n: live.settings?.n ?? planned, pro: live.settings?.pro ?? 0 },
    } : saved?.steps?.length ? {
      mode: saved.settings?.agentMode ?? 'auto', awaiting: false, steps: saved.steps,
      brief: { niche: saved.settings?.niche ?? '', language: LANGUAGE(saved.settings?.language), idea: saved.settings?.idea ?? '', n: saved.settings?.n ?? planned, pro: saved.settings?.pro ?? 0 },
    } : undefined,
    inputs: inputsOf(live ? live.settings : saved?.settings, (live?.profile ?? row?.profile ?? {}) as Record<string, unknown>),
  }
}

export const runningRunId = (accountId: string): string | null => activeRun(accountId)?.id ?? null
