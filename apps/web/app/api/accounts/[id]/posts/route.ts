import { existsSync } from 'node:fs'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { MIN_AHEAD_MS } from '@shorts/core'
import { claimPost, createPost, deletePost, listPosts, listShorts, sharedDb, updatePost } from '@shorts/db'
import { ownedAccount } from '@/lib/accounts'
import { uploadPost, videoPath } from '@/lib/publish'

export const dynamic = 'force-dynamic'

const Body = z.object({
  /** Publish at once instead of at a time. */
  now: z.boolean().default(false),
  items: z.array(z.object({ shortId: z.string().uuid(), publishAt: z.string().datetime().optional() })).min(1).max(20),
})

/**
 * Schedule shorts, or post them now. A scheduled short waits in our queue (so it can still be moved or cancelled) and
 * the scheduler uploads it shortly before its time.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { uid, account } = await ownedAccount((await ctx.params).id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (account.platform !== 'youtube') return NextResponse.json({ error: 'Instagram posting is coming soon.' }, { status: 409 })
  if (account.status !== 'connected') return NextResponse.json({ error: 'Reconnect this YouTube channel first.' }, { status: 409 })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose at least one short.' }, { status: 400 })
  const { items, now } = parsed.data

  const db = sharedDb()
  const shorts = new Map((await listShorts(db, account.id)).map((s) => [s.id, s]))
  const posts = await listPosts(db, account.id)
  const planned = []
  for (const it of items) {
    const short = shorts.get(it.shortId)
    shorts.delete(it.shortId)
    if (!short) return NextResponse.json({ error: 'That short no longer exists.' }, { status: 404 })
    if (short.state !== 'ready') return NextResponse.json({ error: `"${short.title}" did not pass its checks, so it cannot be posted.` }, { status: 409 })
    // "Post now" also works on a short still waiting in the queue: the waiting post goes out early.
    const queued = now && short.post?.status === 'queued' ? short.post : undefined
    if (short.post && !queued) return NextResponse.json({ error: `"${short.title}" is already scheduled or posted.` }, { status: 409 })
    if (!short.videoFile || !existsSync(videoPath(short.videoFile))) return NextResponse.json({ error: `The video for "${short.title}" is not on this computer. Make it again.` }, { status: 422 })
    const publishAt = now ? new Date() : it.publishAt ? new Date(it.publishAt) : undefined
    if (!publishAt || (!now && publishAt.getTime() < Date.now() + MIN_AHEAD_MS)) {
      return NextResponse.json({ error: 'Pick a time at least 15 minutes from now, or use Post now.' }, { status: 422 })
    }
    planned.push({ short, queued, publishAt })
  }

  const uploads: string[] = []
  for (const { short, queued, publishAt } of planned) {
    for (const old of posts) if (old.generatedShortId === short.id && (old.status === 'failed' || old.status === 'deleted_on_platform')) await deletePost(db, old.id)
    if (queued) {
      // Claim first: the scheduler may be picking it up at this moment.
      if (!(await claimPost(db, queued.id))) continue
      await updatePost(db, queued.id, { publishAt })
      uploads.push(queued.id)
    } else {
      const post = await createPost(db, {
        connectedAccountId: account.id, generatedShortId: short.id, title: short.title, description: short.description, hashtags: short.hashtags,
        aiGenerated: short.aiGenerated, videoFile: short.videoFile!, publishAt, status: now ? 'uploading' : 'queued',
      })
      if (now) uploads.push(post.id)
    }
  }
  // One at a time, so a batch never hits YouTube in parallel. The request returns at once.
  void (async () => { for (const p of uploads) await uploadPost(uid, account.id, p) })()
  return NextResponse.json({ ok: true, count: planned.length }, { status: 202 })
}
