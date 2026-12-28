import {
  creditBalance, listShorts, listTestShorts, notify, purgeOldResearch, recentFingerprints, recordTopics, recordUsage, saveRun, saveRunShorts, sharedDb, spentSince, spentSinceByUser,
  type AccountWithProfile, type UsageRecord,
} from '@shorts/db'
import { exploreTestWrapper, exploreWrapper, testExploreOn } from './explore'
import { shortRow } from './shorts'
import { activeRun, startRun, type RunRecord } from './store'
import { basicEstimateUsd, basicWrapper, creditMultiplier, dailyCapUsd, exploreEstimateUsd, proEstimateUsd } from './video'
import { proFor } from './pro'

/** Most real money one account's runs may spend per day (sample runs cost nothing real, so they are not capped). */

export const costOf = (r: { discoverUsd: number; shorts: { costUsd: number }[] }) => r.discoverUsd + r.shorts.reduce((a, s) => a + s.costUsd, 0)

export type StartResult = { id: string } | { error: string; status: number; code?: 'credits'; needed?: number; balance?: number }

/** Start a run for one connected account, using that account's saved profile. */
export function beginRun(uid: string, account: AccountWithProfile, count?: number, proCount = 0): Promise<StartResult> {
  return begin(uid, { account }, count, proCount)
}

/** What a test run is about: whatever is trending today, in one niche or any, in one language. */
export interface TestRunInput { niche?: string; language?: 'en' | 'hi' }

/** A test run: made from today's trends, before any channel is linked. Watch and download only. */
export function beginTestRun(uid: string, input: TestRunInput, count?: number, proCount = 0): Promise<StartResult> {
  return begin(uid, { test: input }, count, proCount)
}

/** The key a run is tracked under: the channel's id, or one test run at a time per user. */
export const testKey = (uid: string) => `test:${uid}`

async function begin(uid: string, target: { account: AccountWithProfile } | { test: TestRunInput }, count?: number, proCount = 0): Promise<StartResult> {
  const account = 'account' in target ? target.account : undefined
  const test = 'test' in target ? target.test : undefined
  const key = account ? account.id : testKey(uid)
  const p = account
    ? account.profile
    : { name: 'Test run', niche: test?.niche?.trim() || 'whatever is trending today', audience: 'everyone', tone: 'friendly', language: test?.language ?? 'en', bannedTopics: [] as string[], shortsPerRun: 3 }
  if (account && (!p.name.trim() || !p.niche.trim())) return { status: 422, error: 'Fill in the channel name and niche in the profile first.' }
  // One run at a time per account, or per user for test runs.
  if (activeRun(key)) return { status: 409, error: account ? 'A run is already in progress for this channel.' : 'A test run is already in progress.' }

  const db = sharedDb()

  // Explore (real topics and scripts) is on when a Pollinations or Gemini key is set; otherwise the run stays a sample.
  await purgeOldResearch(db)
  const done = account
    ? (await listShorts(db, account.id)).filter((s) => s.post).map((s) => s.topicTitle)
    : (await listTestShorts(db, uid)).map((s) => s.topicTitle)
  const wrap = account
    ? exploreWrapper(account, done)
    : testExploreOn() ? exploreTestWrapper({ niche: p.niche, language: p.language === 'hi' ? 'hi' : 'en' }, done) : undefined
  // Basic video (voice, pictures, captions) on top of Explore's scripts, when Pollinations is set up.
  const media = await basicWrapper(!!wrap)

  // Runs that use real services cost real money, so they are capped per channel per day.
  if (wrap || media) {
    const start = new Date(); start.setHours(0, 0, 0, 0)
    const spent = account ? await spentSince(db, account.id, start) : await spentSinceByUser(db, uid, start)
    if (spent >= dailyCapUsd()) return { status: 429, error: 'Today’s limit for this channel is reached. Try again tomorrow.' }
  }

  // Paid calls are charged as they happen; the balance must cover a rough estimate before anything starts.
  const n = count ?? p.shortsPerRun
  const pro = media && await proFor(uid) ? Math.min(Math.max(0, proCount), n) : 0
  const basicUsd = media ? basicEstimateUsd() : 0
  const needUsd = (wrap ? exploreEstimateUsd() : 0) + basicUsd * (n - pro) + proEstimateUsd() * pro
  if (needUsd > 0) {
    const balance = (await creditBalance(db, uid)) / 1e6
    if (balance < needUsd) {
      await notify(db, uid, {
        kind: 'run_blocked', title: 'Run could not start', detail: `It needs about ${needUsd.toFixed(2)} credits; you have ${balance.toFixed(2)}.`,
        actionLabel: 'Add credits', href: '/usage?add=1', dedupeKey: `blocked:${key}:${new Date().toISOString().slice(0, 10)}`,
      })
      return { status: 402, code: 'credits', needed: needUsd, balance, error: 'Not enough credits for this run.' }
    }
  }

  /** Charge every paid call made so far (safe to repeat: each call is charged once). */
  const charge = async (run: RunRecord) => {
    // A call counts as failed when its short ended without a usable video. It is still charged: the provider charged us.
    const failed = (state: string) => state === 'failed' || state === 'needs_attention'
    const items: UsageRecord[] = [
      ...(run.result.discoverUsage ?? []).map((u) => ({ ...u, ok: true })),
      ...run.result.shorts.flatMap((s) => (s.usage ?? []).map((u) => ({ ...u, shortKey: s.id, shortTitle: s.topic.title, ok: !failed(s.state) }))),
    ]
    await recordUsage(db, uid, { accountId: account?.id, runId: run.id }, items, creditMultiplier())
  }

  // Each short is saved once, as soon as it is finished, including ones that did not become ready.
  const kept = new Set<string>()
  const keep = async (run: RunRecord, all = false) => {
    const fresh = run.result.shorts.filter((s) => !kept.has(s.id) && (all || ['ready', 'needs_attention', 'failed'].includes(s.state)))
    await saveRunShorts(db, account ? account.id : { userId: uid }, run.id, run.sample, fresh.map((s) => shortRow(s, s.videoKey ? `${run.id}-${s.videoKey}` : undefined)))
    for (const s of fresh) kept.add(s.id)
    // Remember what we made so the next run does not repeat it. Sample topics are never saved.
    if (wrap && account) await recordTopics(db, account.profile.id, fresh.map((s) => ({ title: s.topic.title, fingerprint: s.topic.fingerprint })))
  }
  const saveProgress = (run: RunRecord) => saveRun(db, {
    id: run.id, accountId: account?.id ?? null, userId: uid, sample: run.sample, status: run.status, error: run.error,
    profile: run.profile as unknown as Record<string, unknown>, result: run.result as unknown as Record<string, unknown>,
    topicCount: run.result.topics.length, shortCount: run.result.shorts.length, readyCount: run.result.shorts.filter((s) => s.state === 'ready').length,
    costUsd: costOf(run.result), startedAt: new Date(run.startedAt), finishedAt: run.finishedAt ? new Date(run.finishedAt) : new Date(),
  })

  /** One message per run, not per short. */
  const announce = async (run: RunRecord) => {
    const ready = run.result.shorts.filter((s) => s.state === 'ready').length
    const bad = run.result.shorts.length - ready
    const href = account ? `/accounts/${account.id}/runs/${run.id}` : `/test/${run.id}`
    if (ready) await notify(db, uid, { kind: 'ready', title: `${ready} ${ready === 1 ? 'short is' : 'shorts are'} ready to watch`, detail: account?.title ?? 'Test run', actionLabel: account ? 'Watch and choose' : 'Watch', href, dedupeKey: `run:${run.id}:ready` })
    if (bad) await notify(db, uid, { kind: 'attention', title: `${bad} ${bad === 1 ? 'short needs' : 'shorts need'} attention`, detail: account?.title ?? 'Test run', actionLabel: 'Open short', href: account ? `/accounts/${account.id}/shorts?tab=attention` : href, dedupeKey: `run:${run.id}:attention` })
    if (run.status === 'failed' || run.result.stopped) await notify(db, uid, { kind: 'run_blocked', title: 'A run stopped', detail: run.result.stopped ?? run.error ?? account?.title ?? 'Test run', actionLabel: 'Open run', href, dedupeKey: `run:${run.id}:stopped` })
  }

  const rec = startRun({
    wrap, media,
    accountId: key, n,
    profile: { name: p.name, niche: p.niche, audience: p.audience, tone: p.tone || 'friendly', language: p.language === 'hi' ? 'hi' : 'en', bannedTopics: p.bannedTopics },
    recent: wrap && account ? await recentFingerprints(db, account.profile.id) : [],
    onCheckpoint: async (run) => { await keep(run); await saveProgress(run); await charge(run) },
    onDone: async () => { await keep(rec, true) },
    onFinish: async (run) => { await saveProgress(run); await charge(run); await announce(run) },
    // A short already started always finishes; the next one only starts if the balance still covers it.
    pro,
    beforeShort: needUsd > 0 ? async (isPro: boolean) => {
      await charge(rec)
      const balance = (await creditBalance(db, uid)) / 1e6
      const perShortUsd = isPro ? proEstimateUsd() : basicUsd
      return balance < perShortUsd ? `Stopped early: your balance of ${balance.toFixed(2)} credits is too low for one more short. Add credits and run again.` : undefined
    } : undefined,
  })
  return { id: rec.id }
}
