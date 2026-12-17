import { rm } from 'node:fs/promises'
import { basename } from 'node:path'
import { NextResponse } from 'next/server'
import { disconnectYoutube } from '@shorts/accounts'
import { deleteUser, listAccounts, listPosts, listShorts, sharedDb } from '@shorts/db'
import { currentUserId, deps, youtubeConfig } from '@/lib/accounts'
import { videoPath } from '@/lib/publish'
import { SESSION_COOKIE } from '@/lib/session'
import { activeRun } from '@/lib/store'

export const dynamic = 'force-dynamic'

/** Delete the signed-in user: access at Google is revoked, video files removed, every row deleted. Posts on YouTube stay. */
export async function DELETE() {
  const uid = await currentUserId()
  const db = sharedDb()
  const accounts = await listAccounts(db, uid)
  if (accounts.some((a) => activeRun(a.id))) return NextResponse.json({ error: 'A run is in progress. Delete your account when it has finished.' }, { status: 409 })
  const cfg = youtubeConfig()
  const files = new Set<string>()
  for (const a of accounts) {
    for (const s of await listShorts(db, a.id)) if (s.videoFile) files.add(s.videoFile)
    for (const p of await listPosts(db, a.id)) files.add(p.videoFile)
    if (cfg && a.platform === 'youtube' && a.status === 'connected') await disconnectYoutube(deps(cfg), a.id).catch((e) => console.error('could not revoke access', e))
  }
  await deleteUser(db, uid)
  for (const f of files) await rm(videoPath(basename(f)), { force: true }).catch((e) => console.error('could not remove video file', e))
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(SESSION_COOKIE)
  return res
}
