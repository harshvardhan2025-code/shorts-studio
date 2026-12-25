import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm'
import type { Db } from './client'
import { connectedAccounts, notifications, postMetrics, scheduledPosts, users } from './schema'

export type Notification = typeof notifications.$inferSelect
/** `research`: nothing trending matched the user's idea, so its topics were researched on the web. */
export type NotificationKind = 'ready' | 'attention' | 'posted' | 'run_blocked' | 'access' | 'research'
export interface NotificationInput { kind: NotificationKind; title: string; detail?: string; actionLabel: string; href: string; dedupeKey: string }

/** Stores one message per event. Ready and posted respect the user's choice; problems are always sent. */
export async function notify(db: Db, userId: string, n: NotificationInput): Promise<void> {
  if (n.kind === 'ready' || n.kind === 'posted') {
    const [u] = await db.select({ p: users.notifyPrefs }).from(users).where(eq(users.id, userId))
    if (u?.p[n.kind] === false) return
  }
  await db.insert(notifications).values({ userId, ...n }).onConflictDoNothing()
}

export const listNotifications = (db: Db, userId: string, limit = 30): Promise<Notification[]> =>
  db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(limit)

export async function unreadCount(db: Db, userId: string): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
  return r!.n
}

export async function markAllRead(db: Db, userId: string): Promise<void> {
  await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
}

export async function recordViews(db: Db, postId: string, day: string, views: number, likes: number): Promise<void> {
  await db.insert(postMetrics).values({ postId, day, views, likes })
    .onConflictDoUpdate({ target: [postMetrics.postId, postMetrics.day], set: { views, likes, capturedAt: new Date() } })
}

/** All view readings of the user's posts, oldest first. */
export async function userMetrics(db: Db, userId: string, since: Date) {
  return db.select({ postId: postMetrics.postId, day: postMetrics.day, views: postMetrics.views, likes: postMetrics.likes, capturedAt: postMetrics.capturedAt })
    .from(postMetrics).innerJoin(scheduledPosts, eq(scheduledPosts.id, postMetrics.postId))
    .innerJoin(connectedAccounts, eq(connectedAccounts.id, scheduledPosts.connectedAccountId))
    .where(and(eq(connectedAccounts.userId, userId), gte(postMetrics.capturedAt, since))).orderBy(postMetrics.capturedAt)
}
