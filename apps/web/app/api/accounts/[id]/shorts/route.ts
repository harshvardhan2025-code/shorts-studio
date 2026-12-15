import { NextResponse } from 'next/server'
import { listShorts, sharedDb, type ShortFilter } from '@shorts/db'
import { ownedAccount } from '@/lib/accounts'

export const dynamic = 'force-dynamic'
const FILTERS = ['all', 'unscheduled', 'scheduled', 'published', 'attention'] as const

/** The account's generated shorts with their schedule state. `?filter=` and `?run=` narrow the list; counts always cover everything. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await ctx.params).id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const q = new URL(req.url).searchParams
  const filter = (FILTERS as readonly string[]).includes(q.get('filter') ?? '') ? (q.get('filter') as ShortFilter) : 'all'
  const run = q.get('run') || undefined
  const db = sharedDb()
  const everything = await listShorts(db, account.id)
  const counts = { all: everything.length, unscheduled: 0, scheduled: 0, published: 0, attention: 0 }
  const runs = new Map<string, { id: string; createdAt: string; count: number; sample: boolean }>()
  for (const s of everything) {
    if (s.state === 'ready' && !s.post) counts.unscheduled++
    if (s.post && s.post.status !== 'published') counts.scheduled++
    if (s.post?.status === 'published') counts.published++
    if (s.state !== 'ready') counts.attention++
    const r = runs.get(s.runId) ?? { id: s.runId, createdAt: s.createdAt.toISOString(), count: 0, sample: s.sample }
    r.count++; runs.set(s.runId, r)
  }
  const shorts = await listShorts(db, account.id, { filter, runId: run })
  return NextResponse.json({ shorts, counts, runs: [...runs.values()] })
}
