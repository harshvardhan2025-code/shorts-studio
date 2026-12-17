import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import {
  creditBalance, listRunSummaries, listShorts, purgeOldResearch, recentFingerprints, recordTopics, recordUsage, saveRun, saveRunShorts, sharedDb, spentSince,
  type UsageRecord,
} from '@shorts/db'
import { videoDir } from '@shorts/providers'
import { INTERRUPTED, activeRun, listRuns, startRun, type RunRecord } from '@/lib/store'
import { exploreWrapper } from '@/lib/explore'
import { basicEstimateUsd, basicWrapper, creditMultiplier, exploreEstimateUsd } from '@/lib/video'
import { ownedAccount } from '@/lib/accounts'

const Body = z.object({ accountId: z.string(), n: z.number().int().min(1).max(10).optional() })
const REAL = () => process.env.PROVIDERS === 'real'
/** Most real money one account's runs may spend per day (sample runs cost nothing real, so they are not capped). */
const DAILY_CAP_USD = () => Number(process.env.MAX_USD_PER_DAY ?? 10)

export const dynamic = 'force-dynamic'

const costOf = (r: { discoverUsd: number; shorts: { costUsd: number }[] }) => r.discoverUsd + r.shorts.reduce((a, s) => a + s.costUsd, 0)

/** Run history for one account, newest first: runs in progress (memory) plus every saved run (database). */
export async function GET(req: Request) {
  const accountId = new URL(req.url).searchParams.get('accountId')
  if (!accountId) return NextResponse.json({ error: 'accountId is required' }, { status: 400 })
  const { account } = await ownedAccount(accountId)
  if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 })
  const live = listRuns(account.id).map((r) => ({
    id: r.id, status: r.status, stage: r.stage, sample: r.sample, startedAt: r.startedAt, finishedAt: r.finishedAt ?? null, error: r.error ?? null,
    topicCount: r.result.topics.length, shortCount: r.result.shorts.length, readyCount: r.result.shorts.filter((s) => s.state === 'ready').length, costUsd: costOf(r.result),
  }))
  const seen = new Set(live.map((r) => r.id))
  const saved = (await listRunSummaries(sharedDb(), account.id)).filter((r) => !seen.has(r.id)).map((r) => ({
    // A saved run still marked running, but not in memory, was cut off.
    id: r.id, status: r.status === 'running' ? 'failed' : r.status, stage: r.status === 'done' ? 'Done' : 'Failed', sample: r.sample, startedAt: r.startedAt.toISOString(), finishedAt: r.finishedAt.toISOString(), error: r.status === 'running' ? INTERRUPTED : r.error,
    topicCount: r.topicCount, shortCount: r.shortCount, readyCount: r.readyCount, costUsd: r.costUsd,
  }))
  return NextResponse.json([...live, ...saved].sort((a, b) => b.startedAt.localeCompare(a.startedAt)))
}

/** Start a run for one connected account, using that account's saved profile. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'accountId is required' }, { status: 400 })
  const { uid, account } = await ownedAccount(parsed.data.accountId)
  if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 })
  const p = account.profile
  if (!p.name.trim() || !p.niche.trim()) return NextResponse.json({ error: 'Fill in the channel name and niche, then save the profile.' }, { status: 422 })

  // Guardrail 1: one run at a time per account.
  if (activeRun(account.id)) return NextResponse.json({ error: 'A run is already in progress for this account. Wait for it to finish.' }, { status: 409 })

  const db = sharedDb()
  // Guardrail 2: daily spend cap per account (real providers only).
  if (REAL()) {
    const start = new Date(); start.setHours(0, 0, 0, 0)
    const spent = await spentSince(db, account.id, start)
    if (spent >= DAILY_CAP_USD()) return NextResponse.json({ error: `Daily spend limit reached ($${spent.toFixed(2)} of $${DAILY_CAP_USD()}). Try again tomorrow.` }, { status: 429 })
  }

  // Explore (real topics and scripts) is on when a Gemini key is set; otherwise the run stays a sample.
  await purgeOldResearch(db)
  const done = (await listShorts(db, account.id)).filter((s) => s.post).map((s) => s.topicTitle)
  const wrap = exploreWrapper(account, done)
  // Basic video (voice, pictures, captions) on top of Explore's scripts, when Pollinations is set up.
  const media = await basicWrapper(!!wrap)

  // Guardrail 3: usage-based credits. Paid calls are charged as they happen; check the balance covers a rough estimate.
  const n = parsed.data.n ?? p.shortsPerRun
  const perShortUsd = media ? basicEstimateUsd() : 0
  const needUsd = (wrap ? exploreEstimateUsd() : 0) + perShortUsd * n
  if (needUsd > 0) {
    const balance = (await creditBalance(db, uid)) / 1e6
    if (balance < needUsd) {
      return NextResponse.json({ error: `Not enough credits: balance ${balance.toFixed(4)}, this run needs about ${needUsd.toFixed(4)}. Add credits on the Usage page.` }, { status: 402 })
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
    await saveRunShorts(db, account.id, run.id, run.sample, fresh.map((s) => {
      const file = s.videoKey ? `${run.id}-${s.videoKey}` : undefined
      return {
        title: s.script?.title ?? s.topic.title, topicTitle: s.topic.title, state: s.state, hook: s.script?.hook ?? '', description: s.script?.description ?? '',
        hashtags: s.script?.hashtags ?? [], aiGenerated: s.aiGenerated, durationS: s.durationS, costUsd: s.costUsd, checks: s.checks, error: s.error,
        videoFile: file && existsSync(join(videoDir(), file)) ? file : undefined,
      }
    }))
    for (const s of fresh) kept.add(s.id)
    // Remember what we made so the next run does not repeat it. Sample topics are never saved.
    if (REAL() || wrap) await recordTopics(db, p.id, fresh.map((s) => ({ title: s.topic.title, fingerprint: s.topic.fingerprint })))
  }
  const saveProgress = (run: RunRecord) => saveRun(db, {
    id: run.id, accountId: account.id, sample: run.sample, status: run.status, error: run.error,
    profile: run.profile as unknown as Record<string, unknown>, result: run.result as unknown as Record<string, unknown>,
    topicCount: run.result.topics.length, shortCount: run.result.shorts.length, readyCount: run.result.shorts.filter((s) => s.state === 'ready').length,
    costUsd: costOf(run.result), startedAt: new Date(run.startedAt), finishedAt: run.finishedAt ? new Date(run.finishedAt) : new Date(),
  })

  const rec = startRun({
    wrap, media,
    accountId: account.id, n,
    profile: { name: p.name, niche: p.niche, audience: p.audience, tone: p.tone || 'friendly', language: p.language === 'hi' ? 'hi' : 'en', bannedTopics: p.bannedTopics },
    recent: REAL() || wrap ? await recentFingerprints(db, p.id) : [],
    onCheckpoint: async (run) => { await keep(run); await saveProgress(run); await charge(run) },
    onDone: async () => { await keep(rec, true) },
    onFinish: async (run) => { await saveProgress(run); await charge(run) },
    // A short already started always finishes; the next one only starts if the balance still covers it.
    beforeShort: perShortUsd > 0 ? async () => {
      await charge(rec)
      const balance = (await creditBalance(db, uid)) / 1e6
      return balance < perShortUsd ? `Stopped early: balance ${balance.toFixed(4)} credits is below the ${perShortUsd.toFixed(2)} one more short needs. Add credits on the Usage page.` : undefined
    } : undefined,
  })
  return NextResponse.json({ id: rec.id }, { status: 202 })
}
