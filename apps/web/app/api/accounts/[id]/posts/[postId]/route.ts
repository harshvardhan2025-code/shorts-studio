import { NextResponse } from 'next/server'
import { z } from 'zod'
import { MIN_AHEAD_MS } from '@shorts/core'
import { cancelPost, deletePost, getPost, reschedulePost, sharedDb, updatePost } from '@shorts/db'
import { ownedAccount } from '@/lib/accounts'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string; postId: string }> }

const TOO_LATE = 'It is too close to the time to change this one. It can only be changed on YouTube now.'

async function find(ctx: Ctx) {
  const { id, postId } = await ctx.params
  const { account } = await ownedAccount(id)
  const post = account && (await getPost(sharedDb(), account.id, postId))
  return account && post ? { account, post } : undefined
}
const missing = () => NextResponse.json({ error: 'not found' }, { status: 404 })

/** Move a queued post to another time. */
export async function PATCH(req: Request, ctx: Ctx) {
  const found = await find(ctx)
  if (!found) return missing()
  const body = z.object({ publishAt: z.string().datetime() }).safeParse(await req.json().catch(() => null))
  if (!body.success || new Date(body.data.publishAt).getTime() < Date.now() + MIN_AHEAD_MS) return NextResponse.json({ error: 'Pick a time at least 15 minutes from now.' }, { status: 422 })
  const ok = await reschedulePost(sharedDb(), found.account.id, found.post.id, new Date(body.data.publishAt))
  return ok ? NextResponse.json({ ok }) : NextResponse.json({ error: TOO_LATE }, { status: 409 })
}

/** Try a failed upload again. It never publishes at once: a passed time moves to the earliest allowed one. */
export async function POST(_req: Request, ctx: Ctx) {
  const found = await find(ctx)
  if (!found) return missing()
  if (found.post.status !== 'failed') return NextResponse.json({ error: 'Only a failed upload can be retried.' }, { status: 409 })
  const publishAt = new Date(Math.max(found.post.publishAt.getTime(), Date.now() + MIN_AHEAD_MS))
  await updatePost(sharedDb(), found.post.id, { status: 'queued', publishAt, error: null })
  return NextResponse.json({ ok: true, publishAt })
}

/** Cancel a scheduled short (it goes back to "Ready to schedule"), or clear a failed upload. */
export async function DELETE(_req: Request, ctx: Ctx) {
  const found = await find(ctx)
  if (!found) return missing()
  if (found.post.status === 'failed' || found.post.status === 'deleted_on_platform') {
    await deletePost(sharedDb(), found.post.id)
    return NextResponse.json({ ok: true })
  }
  const ok = await cancelPost(sharedDb(), found.account.id, found.post.id)
  return ok ? NextResponse.json({ ok }) : NextResponse.json({ error: TOO_LATE }, { status: 409 })
}
