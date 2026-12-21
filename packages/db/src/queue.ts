import { and, eq, gt, lt, lte, sql } from 'drizzle-orm'
import { UPLOAD_LEAD_MS } from '@shorts/core'
import type { Db } from './client'
import type { Post } from './repos'
import { connectedAccounts, generatedShorts, scheduledPosts } from './schema'

/**
 * The publishing queue. A queued post lives only in our database until shortly before its time, so moving or
 * cancelling it needs no access to the video on the platform. Every change is a single conditional statement, so a
 * post being uploaded can never be cancelled or moved at the same moment.
 */
const movable = (accountId: string, postId: string, now: Date) => and(
  eq(scheduledPosts.id, postId), eq(scheduledPosts.connectedAccountId, accountId), eq(scheduledPosts.status, 'queued'),
  gt(scheduledPosts.publishAt, new Date(now.getTime() + UPLOAD_LEAD_MS)),
)

export async function reschedulePost(db: Db, accountId: string, postId: string, publishAt: Date, now = new Date()): Promise<boolean> {
  const rows = await db.update(scheduledPosts).set({ publishAt, delayed: false, updatedAt: now }).where(movable(accountId, postId, now)).returning({ id: scheduledPosts.id })
  return rows.length > 0
}

export async function cancelPost(db: Db, accountId: string, postId: string, now = new Date()): Promise<boolean> {
  const rows = await db.delete(scheduledPosts).where(movable(accountId, postId, now)).returning({ id: scheduledPosts.id })
  return rows.length > 0
}

/** Queued posts whose upload time has come, on accounts that are still connected (others wait for a reconnect). */
export async function duePosts(db: Db, now = new Date()): Promise<(Post & { userId: string })[]> {
  const rows = await db.select().from(scheduledPosts).innerJoin(connectedAccounts, eq(connectedAccounts.id, scheduledPosts.connectedAccountId))
    .where(and(eq(scheduledPosts.status, 'queued'), eq(connectedAccounts.status, 'connected'), lte(scheduledPosts.publishAt, new Date(now.getTime() + UPLOAD_LEAD_MS))))
    .orderBy(scheduledPosts.publishAt)
  return rows.map((r) => ({ ...r.scheduled_posts, userId: r.connected_accounts.userId }))
}

/** True for exactly one caller: the one that may now upload this post. */
export async function claimPost(db: Db, postId: string): Promise<boolean> {
  const rows = await db.update(scheduledPosts).set({ status: 'uploading', error: null, updatedAt: new Date() })
    .where(and(eq(scheduledPosts.id, postId), eq(scheduledPosts.status, 'queued'))).returning({ id: scheduledPosts.id })
  return rows.length > 0
}

/** An upload cut off by a restart may or may not have reached YouTube, so it is failed for the user to look at. */
export async function failStaleUploads(db: Db, before: Date): Promise<void> {
  await db.update(scheduledPosts).set({ status: 'failed', error: 'The upload was interrupted. Check YouTube Studio before trying again.', updatedAt: new Date() })
    .where(and(eq(scheduledPosts.status, 'uploading'), lt(scheduledPosts.updatedAt, before)))
}

/** A remake cut off by a restart goes back to needs attention. */
export async function resetStaleRemakes(db: Db): Promise<void> {
  await db.update(generatedShorts).set({ state: 'needs_attention' }).where(eq(generatedShorts.state, 'remaking'))
}

/** Every post of the user across channels, soonest first. */
export async function listUserPosts(db: Db, userId: string) {
  const rows = await db.select().from(scheduledPosts).innerJoin(connectedAccounts, eq(connectedAccounts.id, scheduledPosts.connectedAccountId))
    .where(eq(connectedAccounts.userId, userId)).orderBy(scheduledPosts.publishAt)
  return rows.map((r) => ({ ...r.scheduled_posts, accountTitle: r.connected_accounts.title }))
}

export async function updateShort(db: Db, accountId: string, shortId: string, patch: Partial<typeof generatedShorts.$inferInsert>): Promise<void> {
  await db.update(generatedShorts).set(patch).where(and(eq(generatedShorts.id, shortId), eq(generatedShorts.connectedAccountId, accountId)))
}

/** Marks a short as being remade. False if it is already being remade or is not waiting for one. */
export async function claimRemake(db: Db, accountId: string, shortId: string): Promise<boolean> {
  const rows = await db.update(generatedShorts).set({ state: 'remaking' })
    .where(and(eq(generatedShorts.id, shortId), eq(generatedShorts.connectedAccountId, accountId), sql`${generatedShorts.state} in ('needs_attention', 'failed')`))
    .returning({ id: generatedShorts.id })
  return rows.length > 0
}

/** True if the file belongs to a short or post of this user. */
export async function ownsVideo(db: Db, userId: string, file: string): Promise<boolean> {
  const [a] = await db.select({ id: generatedShorts.id }).from(generatedShorts).innerJoin(connectedAccounts, eq(connectedAccounts.id, generatedShorts.connectedAccountId))
    .where(and(eq(connectedAccounts.userId, userId), eq(generatedShorts.videoFile, file))).limit(1)
  if (a) return true
  // A test short, made before any channel was linked, belongs to the user directly.
  const [t] = await db.select({ id: generatedShorts.id }).from(generatedShorts).where(and(eq(generatedShorts.userId, userId), eq(generatedShorts.videoFile, file))).limit(1)
  if (t) return true
  const [b] = await db.select({ id: scheduledPosts.id }).from(scheduledPosts).innerJoin(connectedAccounts, eq(connectedAccounts.id, scheduledPosts.connectedAccountId))
    .where(and(eq(connectedAccounts.userId, userId), eq(scheduledPosts.videoFile, file))).limit(1)
  return !!b
}
