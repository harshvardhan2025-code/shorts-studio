import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { recentFingerprints, recordTopics, saveRunShorts, sharedDb, spentSince } from '@shorts/db'
import { videoDir } from '@shorts/providers'
import { activeRun, listRuns, startRun } from '@/lib/store'
import { ownedAccount } from '@/lib/accounts'

const Body = z.object({ accountId: z.string(), n: z.number().int().min(1).max(10).optional() })
const REAL = () => process.env.PROVIDERS === 'real'
/** Most real money one account's runs may spend per day (sample runs cost nothing real, so they are not capped). */
const DAILY_CAP_USD = () => Number(process.env.MAX_USD_PER_DAY ?? 10)

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const accountId = new URL(req.url).searchParams.get('accountId') ?? undefined
  return NextResponse.json(listRuns(accountId).map(({ id, accountId, status, stage, startedAt }) => ({ id, accountId, status, stage, startedAt })))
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
