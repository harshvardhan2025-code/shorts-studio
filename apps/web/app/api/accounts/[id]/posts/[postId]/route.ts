import { NextResponse } from 'next/server'
import { deletePost, getPost, sharedDb } from '@shorts/db'
import { ownedAccount } from '@/lib/accounts'
import { uploadPost } from '@/lib/publish'

export const dynamic = 'force-dynamic'

/** Retry a failed upload. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string; postId: string }> }) {
  const { id, postId } = await ctx.params
  const { account } = await ownedAccount(id)
  const post = account && (await getPost(sharedDb(), account.id, postId))
  if (!account || !post) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (post.status !== 'failed') return NextResponse.json({ error: 'Only failed uploads can be retried.' }, { status: 409 })
  if (post.publishAt.getTime() < Date.now() + 60_000) return NextResponse.json({ error: 'The publish time has passed. Remove this and schedule it again.' }, { status: 422 })
  void uploadPost(account.id, post.id)
  return NextResponse.json({ ok: true }, { status: 202 })
}

/**
 * Remove a post from this list. It does NOT delete the video on YouTube: the app only has upload/read access, so a
 * scheduled video is deleted in YouTube Studio. Posts still uploading cannot be removed.
 */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string; postId: string }> }) {
  const { id, postId } = await ctx.params
  const { account } = await ownedAccount(id)
  const post = account && (await getPost(sharedDb(), account.id, postId))
  if (!account || !post) return NextResponse.json({ error: 'not found' }, { status: 404 })
  if (post.status === 'uploading') return NextResponse.json({ error: 'Wait for the upload to finish.' }, { status: 409 })
  await deletePost(sharedDb(), post.id)
  return NextResponse.json({ ok: true })
}
