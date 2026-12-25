import type { ShortSettings, ShortSettingsInput } from '@shorts/core'
import { HUMAN_MODE } from '@shorts/core/flags'
import {
  creditBalance, getRunRow, getTestRunRow, listShorts, listTestShorts, notify, purgeOldResearch, recentFingerprints, recordTopics, recordUsage, saveLastSettings, saveRun, saveRunShorts, sharedDb, spentSince, spentSinceByUser,
  type AccountWithProfile, type UsageRecord,
} from '@shorts/db'
import { exploreTestWrapper, exploreWrapper, testExploreOn } from './explore'
import { channelSettings, testSettings, withSettings } from './settings'
import { shortRow } from './shorts'
import { activeRun, getRun, startRun, type RunRecord } from './store'
import { STOPPED_BY_USER, type RunResult } from '@shorts/pipeline'
import type { Script, Topic } from '@shorts/core'
import { basicWrapper, creditMultiplier, dailyCapUsd, estimateFor, premiumVoiceAvailable } from './video'

/** Most real money one account's runs may spend per day (sample runs cost nothing real, so they are not capped). */

export const costOf = (r: { discoverUsd: number; shorts: { costUsd: number }[] }) => r.discoverUsd + r.shorts.reduce((a, s) => a + s.costUsd, 0)

export type StartResult = { id: string } | { error: string; status: number; code?: 'credits'; needed?: number; balance?: number }

/**
 * Start a run for one connected account, using that account's saved profile and default settings. `input` is what the user
 * chose for this run (any subset of the settings); it wins over both.
 */
export function beginRun(uid: string, account: AccountWithProfile, input: ShortSettingsInput = {}): Promise<StartResult> {
  return begin(uid, { account }, input)
}

/** A test run: made from today's trends, before any channel is linked. Watch and download only. `input` is the user's choices; the rest are defaults. */
export function beginTestRun(uid: string, input: ShortSettingsInput = {}): Promise<StartResult> {
  return begin(uid, { test: true }, input)
}

/** The key a run is tracked under: the channel's id, or one test run at a time per user. */
export const testKey = (uid: string) => `test:${uid}`

/** What a continued run starts from: the stopped run's id, result and steps, and what is left to make. */
interface Resume { id: string; startedAt: string; steps: { key: string; at: string }[]; result: RunResult; topics: Topic[]; scripts: Record<string, Script>; keptIds: string[] }

/**
 * Continue a run the user stopped (or that stopped for credits), from its last finished step: discovery is not repeated, the
 * shorts already made are kept, a short whose script was written starts at the voice, and the rest are made in order. Runs
 * under the same id, with the settings it started with.
 */
export async function continueRun(uid: string, target: { account: AccountWithProfile } | { test: true }, runId: string): Promise<StartResult> {
  const key = 'account' in target ? target.account.id : testKey(uid)
  const live = getRun(runId)
  if (live && live.accountId !== key) return { status: 404, error: 'Run not found.' }
  if (live?.status === 'running') return { status: 409, error: 'This run is still going.' }
  const db = sharedDb()
  const row = live ? undefined : 'account' in target ? await getRunRow(db, target.account.id, runId) : await getTestRunRow(db, uid, runId)
  if (!live && !row) return { status: 404, error: 'Run not found.' }
  const saved = structuredClone(live?.result ?? row!.result) as unknown as RunResult & { inputs?: { settings: ShortSettings | null; steps: { key: string; at: string }[] } }
  const inputs = live ? { settings: live.settings ?? null, steps: live.steps } : saved.inputs
  delete saved.inputs
  if (!inputs?.settings) return { status: 409, error: 'This run is from before runs could be continued. Run again with the same inputs instead.' }
  if (!saved.selected.length) return { status: 409, error: 'Topics were not found yet when the run stopped, so there is nothing to continue. Run again with the same inputs.' }
  const stopped = saved.shorts.filter((s) => s.error === STOPPED_BY_USER)
  const kept = saved.shorts.filter((s) => s.error !== STOPPED_BY_USER && s.state !== 'queued')
  const made = new Set(kept.map((s) => s.topic.id))
  const topics = saved.selected.filter((t) => !made.has(t.id))
  if (!topics.length) return { status: 409, error: 'Every short of this run is already made.' }
  const scripts = Object.fromEntries(stopped.filter((s) => s.script).map((s) => [s.topic.id, s.script!]))
  saved.shorts = kept
  return begin(uid, target, inputs.settings, {
    id: runId, startedAt: live?.startedAt ?? row!.startedAt.toISOString(), steps: inputs.steps ?? [], result: saved, topics, scripts, keptIds: kept.map((s) => s.id),
  })
}

async function begin(uid: string, target: { account: AccountWithProfile } | { test: true }, input: ShortSettingsInput, resume?: Resume): Promise<StartResult> {
  const channel = 'account' in target ? target.account : undefined
  const key = channel ? channel.id : testKey(uid)
  const s: ShortSettings = channel ? channelSettings(channel, input) : testSettings(input)
  // The channel as the run sees it: its own profile with this run's language, tone and audience on top.
  const account = channel ? withSettings(channel, s) : undefined
  const p = account
    ? account.profile
    : { name: 'Test run', niche: s.niche || 'whatever is trending today', audience: s.audience, tone: s.tone, language: s.language, bannedTopics: [] as string[] }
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
    ? exploreWrapper(account, done, s.idea)
    : testExploreOn() ? exploreTestWrapper({ niche: s.niche, language: s.language, tone: s.tone, audience: s.audience, idea: s.idea }, done) : undefined
  // Basic video (voice, pictures, captions) on top of Explore's scripts, when Pollinations is set up.
  if (s.premiumVoice && !premiumVoiceAvailable()) return { status: 400, error: 'Premium voices need POLLINATIONS_API_KEY_2 (a key allowed to spend paid balance). Switch them off or add the key.' }
  const media = await basicWrapper(!!wrap, undefined, s.premiumVoice, { owner: uid, language: s.language })

  // Runs that use real services cost real money, so they are capped per channel per day.
  if (wrap || media) {
    const start = new Date(); start.setHours(0, 0, 0, 0)
    const spent = account ? await spentSince(db, account.id, start) : await spentSinceByUser(db, uid, start)
    if (spent >= dailyCapUsd()) return { status: 429, error: 'Today’s limit for this channel is reached. Try again tomorrow.' }
  }

  // Paid calls are charged as they happen; the balance must cover a rough estimate before anything starts.
  // A continued run makes only what is left: the Pro ones are still the last of the run's shorts.
  const left = resume ? { n: resume.topics.length, pro: Math.max(0, Math.min(resume.topics.length, s.pro - resume.result.shorts.filter((x) => x.pro).length)) } : undefined
  const est = estimateFor(left ? { ...s, ...left } : s, { explore: !!wrap && !resume, media: !!media })
  const n = est.n
  const pro = est.pro
  const needUsd = est.totalUsd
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
  const kept = new Set<string>(resume?.keptIds ?? [])
  const keep = async (run: RunRecord, all = false) => {
    // A short the user stopped is not saved: continuing the run makes it again from where it stopped.
    const fresh = run.result.shorts.filter((s) => !kept.has(s.id) && s.error !== STOPPED_BY_USER && (all || ['ready', 'needs_attention', 'failed'].includes(s.state)))
    await saveRunShorts(db, account ? account.id : { userId: uid }, run.id, run.sample, fresh.map((s) => shortRow(s, s.videoKey ? `${run.id}-${s.videoKey}` : undefined)))
    for (const s of fresh) kept.add(s.id)
    // Remember what we made so the next run does not repeat it. Sample topics are never saved.
    if (wrap && account) await recordTopics(db, account.profile.id, fresh.map((s) => ({ title: s.topic.title, fingerprint: s.topic.fingerprint })))
  }
  const saveProgress = (run: RunRecord) => saveRun(db, {
    id: run.id, accountId: account?.id ?? null, userId: uid, sample: run.sample, status: run.status, error: run.error,
    profile: run.profile as unknown as Record<string, unknown>,
    // What the user set and the steps the run went through ride along in the result, so the Input step works after a restart.
    result: { ...run.result, inputs: { settings: run.settings ?? null, steps: run.steps } } as unknown as Record<string, unknown>,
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

  let told = false
  const rec = startRun({
    // Only a test run has the screen that answers "ask"; a channel run always runs on its own.
    mode: channel || !HUMAN_MODE ? 'auto' : s.agentMode,
    wrap, media, myVoice: media?.myVoice,
    accountId: key, n, resume: resume ? { id: resume.id, startedAt: resume.startedAt, steps: resume.steps, result: resume.result, topics: resume.topics, scripts: resume.scripts } : undefined,
    settings: s,
    profile: { name: p.name, niche: p.niche, audience: p.audience, tone: p.tone, language: s.language, bannedTopics: p.bannedTopics },
    recent: wrap && account ? await recentFingerprints(db, account.profile.id) : [],
    onCheckpoint: async (run) => {
      await keep(run); await saveProgress(run); await charge(run)
      // Said once, as soon as it happens: nothing trending matched the idea, so its topics were researched on the web.
      const research = run.result.research?.ideaResearch
      if (research && !told) {
        told = true
        await notify(db, uid, { kind: 'research', title: 'Topics researched from your idea', detail: 'No trending Shorts matched it, so topics were written from recent web articles and picked for you.', actionLabel: 'Open run', href: account ? `/accounts/${account.id}/runs/${run.id}` : `/test/${run.id}`, dedupeKey: `research:${run.id}` })
      }
    },
    onDone: async () => { await keep(rec, true) },
    onFinish: async (run) => { await saveProgress(run); await charge(run); await announce(run) },
    // A short already started always finishes; the next one only starts if the balance still covers it.
    pro,
    beforeShort: needUsd > 0 ? async (isPro: boolean) => {
      await charge(rec)
      const balance = (await creditBalance(db, uid)) / 1e6
      const perShortUsd = est.perShortUsd(isPro)
      return balance < perShortUsd ? `Stopped early: your balance of ${balance.toFixed(2)} credits is too low for one more short. Add credits and run again.` : undefined
    } : undefined,
  })
  // Remember the choices for the next run's form. Never lets a failed save stop a run that has started.
  void saveLastSettings(db, uid, s).catch((e) => console.error('could not save last settings', e))
  return { id: rec.id }
}
