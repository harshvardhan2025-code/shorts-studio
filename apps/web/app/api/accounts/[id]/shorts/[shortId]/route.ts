import { rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { NextResponse } from 'next/server'
import { deleteShort, sharedDb } from '@shorts/db'
import { videoDir } from '@shorts/providers'
import { ownedAccount } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

/** Delete a generated short and its video file. A video already on YouTube is not touched. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string; shortId: string }> }) {
  const { id, shortId } = await ctx.params
  const { account } = await ownedAccount(id)
  if (!account) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const r = await deleteShort(sharedDb(), account.id, shortId)
  if (!r.ok) {
    return r.reason === 'uploading'
      ? NextResponse.json({ error: 'Wait for the upload to finish.' }, { status: 409 })
      : NextResponse.json({ error: 'not found' }, { status: 404 })
  }
  // The row is already gone; a file that cannot be removed only wastes disk space.
  if (r.videoFile) await rm(join(videoDir(), basename(r.videoFile)), { force: true }).catch((e) => console.error('could not remove video file', e))
  return NextResponse.json({ ok: true })
}
