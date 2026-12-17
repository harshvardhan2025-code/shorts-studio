import { existsSync } from 'node:fs'
import { LATE_LIMIT_MS } from '@shorts/core'
import { claimPost, connectedAccounts, duePosts, eq, failStaleUploads, notify, resetStaleRemakes, sharedDb, updatePost, users } from '@shorts/db'
import { syncPosts, uploadPost, videoPath } from './publish'
import { dbReady } from './ready'

const TICK_MS = 30_000
const SYNC_MS = 15 * 60_000
const g = globalThis as unknown as { __scheduler?: NodeJS.Timeout; __ticking?: boolean; __synced?: number }

/** Upload every queued post whose time has come. */
export async function publishDue(now = new Date()): Promise<void> {
  const db = sharedDb()
  for (const post of await duePosts(db, now)) {
    // The video is on this machine's disk; another machine sharing the database leaves it alone.
    if (!existsSync(videoPath(post.videoFile))) continue
    if (now.getTime() - post.publishAt.getTime() > LATE_LIMIT_MS) {
      await updatePost(db, post.id, { status: 'failed', error: 'The app was off at the time of this post. Pick a new time.' })
      await notify(db, post.userId, {
        kind: 'access', title: 'A scheduled short was missed', detail: `"${post.title}" was not posted because the app was off.`,
        actionLabel: 'Open shorts', href: `/accounts/${post.connectedAccountId}/shorts?tab=scheduled`, dedupeKey: `missed:${post.id}`,
      })
    } else if (await claimPost(db, post.id)) {
      await uploadPost(post.userId, post.connectedAccountId, post.id)
    }
  }
}

async function syncAll(): Promise<void> {
  const rows = await sharedDb().select({ id: connectedAccounts.id, userId: connectedAccounts.userId }).from(connectedAccounts)
    .innerJoin(users, eq(users.id, connectedAccounts.userId)).where(eq(connectedAccounts.status, 'connected'))
  for (const a of rows) await syncPosts(a.userId, a.id)
}

async function tick(): Promise<void> {
  if (g.__ticking) return
  g.__ticking = true
  try {
    await publishDue()
    if (Date.now() - (g.__synced ?? 0) > SYNC_MS) { g.__synced = Date.now(); await syncAll() }
  } catch (e) {
    console.error('scheduler:', e instanceof Error ? e.message : e)
  } finally {
    g.__ticking = false
  }
}

/** Runs inside the web server. Nothing is published while the server is off; it catches up when it starts. */
export async function startScheduler(): Promise<void> {
  if (g.__scheduler) return
  g.__scheduler = setInterval(() => void tick(), TICK_MS)
  try {
    await dbReady()
    await failStaleUploads(sharedDb(), new Date(Date.now() - 15 * 60_000))
    await resetStaleRemakes(sharedDb())
  } catch (e) {
    console.error('scheduler start:', e instanceof Error ? e.message : e)
  }
  void tick()
}
