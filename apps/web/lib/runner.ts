import {
  creditBalance, listShorts, notify, purgeOldResearch, recentFingerprints, recordTopics, recordUsage, saveRun, saveRunShorts, sharedDb, spentSince,
  type AccountWithProfile, type UsageRecord,
} from '@shorts/db'
import { exploreWrapper } from './explore'
import { shortRow } from './shorts'
import { activeRun, startRun, type RunRecord } from './store'
import { basicEstimateUsd, basicWrapper, creditMultiplier, exploreEstimateUsd } from './video'

/** Most real money one account's runs may spend per day (sample runs cost nothing real, so they are not capped). */
const DAILY_CAP_USD = () => Number(process.env.MAX_USD_PER_DAY ?? 10)

export const costOf = (r: { discoverUsd: number; shorts: { costUsd: number }[] }) => r.discoverUsd + r.shorts.reduce((a, s) => a + s.costUsd, 0)

export type StartResult = { id: string } | { error: string; status: number; code?: 'credits'; needed?: number; balance?: number }

/** Start a run for one connected account, using that account's saved profile. */
export async function beginRun(uid: string, account: AccountWithProfile, count?: number): Promise<StartResult> {
  const p = account.profile
  if (!p.name.trim() || !p.niche.trim()) return { status: 422, error: 'Fill in the channel name and niche in the profile first.' }
  // One run at a time per account.
  if (activeRun(account.id)) return { status: 409, error: 'A run is already in progress for this channel.' }

  const db = sharedDb()

  // Explore (real topics and scripts) is on when a Pollinations or Gemini key is set; otherwise the run stays a sample.
  await purgeOldResearch(db)
  const done = (await listShorts(db, account.id)).filter((s) => s.post).map((s) => s.topicTitle)
  const wrap = exploreWrapper(account, done)
  // Basic video (voice, pictures, captions) on top of Explore's scripts, when Pollinations is set up.
  const media = await basicWrapper(!!wrap)

  // Runs that use real services cost real money, so they are capped per channel per day.
  if (wrap || media) {
    const start = new Date(); start.setHours(0, 0, 0, 0)
    const spent = await spentSince(db, account.id, start)
    if (spent >= DAILY_CAP_USD()) return { status: 429, error: 'Today’s limit for this channel is reached. Try again tomorrow.' }
  }

  // Paid calls are charged as they happen; the balance must cover a rough estimate before anything starts.
  const n = count ?? p.shortsPerRun
  const perShortUsd = media ? basicEstimateUsd() : 0
  const needUsd = (wrap ? exploreEstimateUsd() : 0) + perShortUsd * n
  if (needUsd > 0) {
    const balance = (await creditBalance(db, uid)) / 1e6
    if (balance < needUsd) {
      await notify(db, uid, {
        kind: 'run_blocked', title: 'Run could not start', detail: `It needs about ${needUsd.toFixed(2)} credits; you have ${balance.toFixed(2)}.`,
        actionLabel: 'Add credits', href: '/usage?add=1', dedupeKey: `blocked:${account.id}:${new Date().toISOString().slice(0, 10)}`,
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
    await recordUsage(db, uid, { accountId: account.id, runId: run.id }, items, creditMultiplier())
  }

  // Each short is saved once, as soon as it is finished, including ones that did not become ready.
  const kept = new Set<string>()
  const keep = async (run: RunRecord, all = false) => {
    const fresh = run.result.shorts.filter((s) => !kept.has(s.id) && (all || ['ready', 'needs_attention', 'failed'].includes(s.state)))
    await saveRunShorts(db, account.id, run.id, run.sample, fresh.map((s) => shortRow(s, s.videoKey ? `${run.id}-${s.videoKey}` : undefined)))
    for (const s of fresh) kept.add(s.id)
    // Remember what we made so the next run does not repeat it. Sample topics are never saved.
    if (wrap) await recordTopics(db, p.id, fresh.map((s) => ({ title: s.topic.title, fingerprint: s.topic.fingerprint })))
  }
  const saveProgress = (run: RunRecord) => saveRun(db, {
    id: run.id, accountId: account.id, sample: run.sample, status: run.status, error: run.error,
    profile: run.profile as unknown as Record<string, unknown>, result: run.result as unknown as Record<string, unknown>,
    topicCount: run.result.topics.length, shortCount: run.result.shorts.length, readyCount: run.result.shorts.filter((s) => s.state === 'ready').length,
    costUsd: costOf(run.result), startedAt: new Date(run.startedAt), finishedAt: run.finishedAt ? new Date(run.finishedAt) : new Date(),
  })

  /** One message per run, not per short. */
  const announce = async (run: RunRecord) => {
    const ready = run.result.shorts.filter((s) => s.state === 'ready').length
    const bad = run.result.shorts.length - ready
    const href = `/accounts/${account.id}/runs/${run.id}`
    if (ready) await notify(db, uid, { kind: 'ready', title: `${ready} ${ready === 1 ? 'short is' : 'shorts are'} ready to watch`, detail: account.title, actionLabel: 'Watch and choose', href, dedupeKey: `run:${run.id}:ready` })
    if (bad) await notify(db, uid, { kind: 'attention', title: `${bad} ${bad === 1 ? 'short needs' : 'shorts need'} attention`, detail: account.title, actionLabel: 'Open short', href: `/accounts/${account.id}/shorts?tab=attention`, dedupeKey: `run:${run.id}:attention` })
    if (run.status === 'failed' || run.result.stopped) await notify(db, uid, { kind: 'run_blocked', title: 'A run stopped', detail: run.result.stopped ?? run.error ?? account.title, actionLabel: 'Open run', href, dedupeKey: `run:${run.id}:stopped` })
  }

  const rec = startRun({
    wrap, media,
    accountId: account.id, n,
    profile: { name: p.name, niche: p.niche, audience: p.audience, tone: p.tone || 'friendly', language: p.language === 'hi' ? 'hi' : 'en', bannedTopics: p.bannedTopics },
    recent: wrap ? await recentFingerprints(db, p.id) : [],
    onCheckpoint: async (run) => { await keep(run); await saveProgress(run); await charge(run) },
    onDone: async () => { await keep(rec, true) },
    onFinish: async (run) => { await saveProgress(run); await charge(run); await announce(run) },
    // A short already started always finishes; the next one only starts if the balance still covers it.
    beforeShort: perShortUsd > 0 ? async () => {
      await charge(rec)
      const balance = (await creditBalance(db, uid)) / 1e6
      return balance < perShortUsd ? `Stopped early: your balance of ${balance.toFixed(2)} credits is too low for one more short. Add credits and run again.` : undefined
    } : undefined,
  })
  return { id: rec.id }
}
