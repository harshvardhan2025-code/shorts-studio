import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { listRunSummaries, recentFingerprints, recordTopics, saveRun, saveRunShorts, sharedDb, spentSince } from '@shorts/db'
import { videoDir } from '@shorts/providers'
import { activeRun, listRuns, startRun } from '@/lib/store'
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
    id: r.id, status: r.status, stage: r.status === 'done' ? 'Done' : 'Failed', sample: r.sample, startedAt: r.startedAt.toISOString(), finishedAt: r.finishedAt.toISOString(), error: r.error,
    topicCount: r.topicCount, shortCount: r.shortCount, readyCount: r.readyCount, costUsd: r.costUsd,
  }))
  return NextResponse.json([...live, ...saved].sort((a, b) => b.startedAt.localeCompare(a.startedAt)))
}

/** Start a run for one connected account, using that account's saved profile. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'accountId is required' }, { status: 400 })
  const { account } = await ownedAccount(parsed.data.accountId)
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

  const rec = startRun({
    accountId: account.id, n: parsed.data.n ?? p.shortsPerRun,
    profile: { name: p.name, niche: p.niche, audience: p.audience, tone: p.tone || 'friendly', language: p.language === 'hi' ? 'hi' : 'en', bannedTopics: p.bannedTopics },
    recent: REAL() ? await recentFingerprints(db, p.id) : [],
    onFinish: async (run) => {
      await saveRun(db, {
        id: run.id, accountId: account.id, sample: run.sample, status: run.status === 'done' ? 'done' : 'failed', error: run.error,
        profile: run.profile as unknown as Record<string, unknown>, result: run.result as unknown as Record<string, unknown>,
        topicCount: run.result.topics.length, shortCount: run.result.shorts.length, readyCount: run.result.shorts.filter((s) => s.state === 'ready').length,
        costUsd: costOf(run.result), startedAt: new Date(run.startedAt), finishedAt: new Date(run.finishedAt ?? Date.now()),
      })
    },
    onDone: async (r, meta) => {
      // Keep every short (so re-running never loses work), including ones that did not become ready.
      await saveRunShorts(db, account.id, meta.runId, meta.sample, r.shorts.map((s) => {
        const file = s.videoKey ? `${meta.runId}-${s.videoKey}` : undefined
        return {
          title: s.script?.title ?? s.topic.title, topicTitle: s.topic.title, state: s.state, hook: s.script?.hook ?? '', description: s.script?.description ?? '',
          hashtags: s.script?.hashtags ?? [], aiGenerated: s.aiGenerated, durationS: s.durationS, costUsd: s.costUsd, checks: s.checks, error: s.error,
          videoFile: file && existsSync(join(videoDir(), file)) ? file : undefined,
        }
      }))
      // Remember what we made so the next run does not repeat it. Sample topics are never saved.
      if (REAL()) await recordTopics(db, p.id, r.selected.map((t) => ({ title: t.title, fingerprint: t.fingerprint })))
    },
  })
  return NextResponse.json({ id: rec.id }, { status: 202 })
}
