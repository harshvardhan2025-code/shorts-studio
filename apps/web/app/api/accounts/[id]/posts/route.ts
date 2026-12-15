import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createPost, getShort, listPosts, listShorts, sharedDb } from '@shorts/db'
import { videoDir } from '@shorts/providers'
import { ownedAccount } from '@/lib/accounts'
import { syncPosts, uploadPost } from '@/lib/publish'

export const dynamic = 'force-dynamic'

const Body = z.object({
  items: z.array(z.object({ shortId: z.string().uuid(), title: z.string().trim().min(1).max(100).optional(), publishAt: z.string().datetime() })).min(1).max(20),
})

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await ctx.params).id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const sync = new URL(req.url).searchParams.get('sync') === '1'
  return NextResponse.json({ posts: sync ? await syncPosts(account.id) : await listPosts(sharedDb(), account.id) })
}

/** Schedule chosen shorts: store each post, then upload to YouTube in the background as private with a publish time. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { account } = await ownedAccount((await ctx.params).id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (account.platform !== 'youtube') return NextResponse.json({ error: 'Only YouTube is supported for now.' }, { status: 409 })
  if (account.status !== 'connected') return NextResponse.json({ error: 'Reconnect this YouTube channel first.' }, { status: 409 })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose at least one short and a publish time for each.' }, { status: 400 })

  const db = sharedDb()
  // Only ready shorts that no active post holds can be scheduled (also stops double scheduling).
  const free = new Map((await listShorts(db, account.id, { filter: 'unscheduled' })).map((s) => [s.id, s]))
  const rows = []
  const seen = new Set<string>()
  for (const it of parsed.data.items) {
    const short = free.get(it.shortId)
    if (!short || seen.has(it.shortId)) {
      const known = await getShort(db, account.id, it.shortId)
      return NextResponse.json({ error: known ? `"${known.title}" is already scheduled or not ready.` : 'That short no longer exists.' }, { status: known ? 409 : 404 })
    }
    seen.add(it.shortId)
    if (!short.videoFile || !existsSync(join(videoDir(), short.videoFile))) return NextResponse.json({ error: `The video file for "${short.title}" is missing. Run the pipeline again.` }, { status: 422 })
    const publishAt = new Date(it.publishAt)
    if (publishAt.getTime() < Date.now() + 5 * 60_000) return NextResponse.json({ error: 'Pick a time at least 5 minutes from now.' }, { status: 422 })
    rows.push({ connectedAccountId: account.id, generatedShortId: short.id, title: it.title ?? short.title, description: short.description, hashtags: short.hashtags, aiGenerated: short.aiGenerated, videoFile: short.videoFile, publishAt })
  }
  const posts = []
  for (const r of rows) posts.push(await createPost(db, r))
  // Sequential, so a batch never hits YouTube in parallel. The request returns at once; the page polls for progress.
  void (async () => { for (const p of posts) await uploadPost(account.id, p.id) })()
  return NextResponse.json({ posts }, { status: 202 })
}
