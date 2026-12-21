import { and, eq, gte, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from './client'
import { channelProfiles, connectedAccounts, generatedShorts, pastTopics, pipelineRuns, scheduledPosts, users } from './schema'

export type Account = typeof connectedAccounts.$inferSelect
export type Profile = typeof channelProfiles.$inferSelect
export type AccountWithProfile = Account & { profile: Profile }

export async function ensureUser(db: Db, email: string) {
  const [u] = await db.insert(users).values({ email }).onConflictDoUpdate({ target: users.email, set: { email } }).returning()
  return u!
}

export interface AccountInput {
  userId: string; platform: 'youtube' | 'instagram'; externalId: string; handle?: string | null; title: string
  accessTokenEnc: string; refreshTokenEnc: string; expiresAt: Date; scopes: string[]; info: Record<string, unknown>
}

/**
 * Link (or relink) an account. The profile is created in the same transaction, so every account always has
 * exactly one. Relinking the same channel refreshes tokens but keeps whatever the user filled in.
 */
export async function upsertAccount(db: Db, i: AccountInput): Promise<AccountWithProfile> {
  return db.transaction(async (tx) => {
    const [account] = await tx.insert(connectedAccounts).values({ ...i, status: 'connected' }).onConflictDoUpdate({
      target: [connectedAccounts.userId, connectedAccounts.platform, connectedAccounts.externalId],
      set: {
        handle: i.handle ?? null, title: i.title, accessTokenEnc: i.accessTokenEnc, refreshTokenEnc: i.refreshTokenEnc,
        expiresAt: i.expiresAt, scopes: i.scopes, info: i.info, status: 'connected',
      },
    }).returning()
    await tx.insert(channelProfiles).values({ connectedAccountId: account!.id, name: i.title, autofilledFields: ['name'] }).onConflictDoNothing()
    const [profile] = await tx.select().from(channelProfiles).where(eq(channelProfiles.connectedAccountId, account!.id))
    return { ...account!, profile: profile! }
  })
}

export async function listAccounts(db: Db, userId: string): Promise<AccountWithProfile[]> {
  const rows = await db.select().from(connectedAccounts).innerJoin(channelProfiles, eq(channelProfiles.connectedAccountId, connectedAccounts.id))
    .where(eq(connectedAccounts.userId, userId)).orderBy(connectedAccounts.linkedAt)
  return rows.map((r) => ({ ...r.connected_accounts, profile: r.channel_profiles }))
}

/** Always scope by owner: a user must never reach another user's account by guessing an id. */
export async function getOwnedAccount(db: Db, userId: string, id: string): Promise<AccountWithProfile | undefined> {
  if (!z.string().uuid().safeParse(id).success) return undefined
  const rows = await db.select().from(connectedAccounts).innerJoin(channelProfiles, eq(channelProfiles.connectedAccountId, connectedAccounts.id))
    .where(and(eq(connectedAccounts.id, id), eq(connectedAccounts.userId, userId)))
  const r = rows[0]
  return r && { ...r.connected_accounts, profile: r.channel_profiles }
}

export async function updateTokens(db: Db, id: string, t: { accessTokenEnc: string; expiresAt: Date }) {
  await db.update(connectedAccounts).set(t).where(eq(connectedAccounts.id, id))
}
export async function setAccountStatus(db: Db, id: string, status: Account['status']) {
  await db.update(connectedAccounts).set({ status }).where(eq(connectedAccounts.id, id))
}
export async function updateAccountInfo(db: Db, id: string, p: { info: Record<string, unknown>; title: string; handle?: string | null }) {
  await db.update(connectedAccounts).set({ info: p.info, title: p.title, handle: p.handle ?? null }).where(eq(connectedAccounts.id, id))
}

/** Remove the link and wipe the tokens, but keep the profile so reconnecting restores everything. */
export async function disconnectAccount(db: Db, id: string) {
  await db.update(connectedAccounts).set({ status: 'disconnected', accessTokenEnc: null, refreshTokenEnc: null, expiresAt: null }).where(eq(connectedAccounts.id, id))
}
/** Delete the account and, by cascade, its profile and past topics. */
export async function deleteAccount(db: Db, id: string) {
  await db.delete(connectedAccounts).where(eq(connectedAccounts.id, id))
}

// ── Profiles ──────────────────────────────────────────────────────────────────

export const ProfilePatch = z.object({
  name: z.string().trim().max(120),
  niche: z.string().trim().max(200),
  audience: z.string().trim().max(200),
  tone: z.string().trim().max(120),
  language: z.enum(['en', 'hi']),
  keywords: z.array(z.string().trim().min(1).max(60)).max(30),
  bannedTopics: z.array(z.string().trim().min(1).max(60)).max(30),
  shortsPerRun: z.number().int().min(1).max(10),
  schedule: z.object({
    cadencePerWeek: z.number().min(0).max(21).optional(),
    slots: z.array(z.object({ day: z.number().int().min(0).max(6), hour: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59).optional() })).max(21).optional(),
    tz: z.string().max(60).optional(),
  }),
}).partial().strict()
export type ProfilePatchInput = z.infer<typeof ProfilePatch>

/** A user's own edit. Any field they touch stops counting as "autofilled". */
export async function updateProfile(db: Db, accountId: string, patch: unknown): Promise<Profile> {
  const p = ProfilePatch.parse(patch)
  const [cur] = await db.select().from(channelProfiles).where(eq(channelProfiles.connectedAccountId, accountId))
  if (!cur) throw new Error('profile not found')
  const touched = Object.keys(p)
  const [row] = await db.update(channelProfiles).set({
    ...p, autofilledFields: cur.autofilledFields.filter((f) => !touched.includes(f)), updatedAt: new Date(),
  }).where(eq(channelProfiles.connectedAccountId, accountId)).returning()
  return row!
}

const AUTOFILL_FIELDS = ['name', 'niche', 'audience', 'tone', 'language', 'keywords'] as const

/**
 * Fill from the platform, but only fields the user has left empty, and only with values the platform provided.
 * Language counts as empty until the user sets it or it is autofilled once.
 */
export async function applyAutofill(db: Db, accountId: string, s: Partial<Record<(typeof AUTOFILL_FIELDS)[number], string | string[]>>): Promise<Profile> {
  const [cur] = await db.select().from(channelProfiles).where(eq(channelProfiles.connectedAccountId, accountId))
  if (!cur) throw new Error('profile not found')
  const set: Partial<typeof channelProfiles.$inferInsert> = {}
  const filled: string[] = []
  const isEmpty = (f: (typeof AUTOFILL_FIELDS)[number]) =>
    f === 'keywords' ? cur.keywords.length === 0 : f === 'language' ? cur.autofilledFields.includes('language') || (cur.language === 'en' && cur.updatedAt.getTime() === cur.createdAt.getTime()) : !String(cur[f]).trim()
  for (const f of AUTOFILL_FIELDS) {
    const v = s[f]
    if (v === undefined || (Array.isArray(v) ? v.length === 0 : !String(v).trim())) continue
    if (!isEmpty(f)) continue
    if (f === 'keywords') set.keywords = v as string[]
    else if (f === 'language') { if (v === 'en' || v === 'hi') set.language = v } else set[f] = String(v).trim()
    filled.push(f)
  }
  if (!filled.length) return cur
  const [row] = await db.update(channelProfiles).set({ ...set, autofilledFields: [...new Set([...cur.autofilledFields, ...filled])] })
    .where(eq(channelProfiles.connectedAccountId, accountId)).returning()
  return row!
}

export async function setEmbedding(db: Db, profileId: string, embedding: number[]) {
  if (embedding.length !== 1536) throw new Error('embedding must have 1536 dimensions')
  await db.update(channelProfiles).set({ embedding }).where(eq(channelProfiles.id, profileId))
}

// ── Past topics ───────────────────────────────────────────────────────────────

export async function recordTopics(db: Db, profileId: string, topics: { title: string; fingerprint: string }[]) {
  if (!topics.length) return
  await db.insert(pastTopics).values(topics.map((t) => ({ profileId, ...t }))).onConflictDoNothing()
}
export async function recentFingerprints(db: Db, profileId: string, days = 30): Promise<string[]> {
  const since = new Date(Date.now() - days * 86400000)
  const rows = await db.select({ f: pastTopics.fingerprint }).from(pastTopics).where(and(eq(pastTopics.profileId, profileId), gte(pastTopics.createdAt, since)))
  return rows.map((r) => r.f)
}
export const countAccounts = async (db: Db): Promise<number> => (await db.select({ n: sql<number>`count(*)::int` }).from(connectedAccounts))[0]!.n

export type Post = typeof scheduledPosts.$inferSelect
export interface PostInput {
  connectedAccountId: string; generatedShortId?: string | null; title: string; description: string; hashtags: string[]; aiGenerated: boolean; videoFile: string; publishAt: Date
  /** Defaults to 'uploading'. A scheduled short starts as 'queued'. */
  status?: 'queued' | 'uploading'
}

export async function createPost(db: Db, p: PostInput): Promise<Post> {
  const [row] = await db.insert(scheduledPosts).values(p).returning()
  return row!
}

/** Posts of one account, soonest first. Ownership is checked by the caller through getOwnedAccount. */
export async function listPosts(db: Db, accountId: string): Promise<Post[]> {
  return db.select().from(scheduledPosts).where(eq(scheduledPosts.connectedAccountId, accountId)).orderBy(scheduledPosts.publishAt)
}

export async function getPost(db: Db, accountId: string, postId: string): Promise<Post | undefined> {
  const [row] = await db.select().from(scheduledPosts).where(and(eq(scheduledPosts.id, postId), eq(scheduledPosts.connectedAccountId, accountId)))
  return row
}

export async function updatePost(db: Db, postId: string, patch: Partial<Pick<Post, 'status' | 'platformVideoId' | 'error' | 'publishAt' | 'title' | 'description' | 'delayed'>>): Promise<void> {
  await db.update(scheduledPosts).set({ ...patch, updatedAt: new Date() }).where(eq(scheduledPosts.id, postId))
}

export async function deletePost(db: Db, postId: string): Promise<void> {
  await db.delete(scheduledPosts).where(eq(scheduledPosts.id, postId))
}

// ── Generated shorts (the library) ─────────────────────────────────────────────

export type GeneratedShort = typeof generatedShorts.$inferSelect
export interface ShortInput {
  title: string; topicTitle: string; state: string; hook: string; description: string; hashtags: string[]; aiGenerated: boolean
  durationS?: number; costUsd: number; checks: { check: string; level: string; detail: string }[]; error?: string; videoFile?: string
  script?: Record<string, unknown>; topic?: Record<string, unknown>
}

/** Save everything a run produced (ready, needs-attention and failed shorts alike), so nothing is lost on re-run or restart. */
export async function saveRunShorts(db: Db, owner: string | { userId: string }, runId: string, sample: boolean, shorts: ShortInput[]): Promise<void> {
  if (!shorts.length) return
  // A channel id, or { userId } for a test run that has no channel yet.
  const who = typeof owner === 'string' ? { connectedAccountId: owner } : { connectedAccountId: null, userId: owner.userId }
  await db.insert(generatedShorts).values(shorts.map((s) => ({
    ...who, runId, sample, topicTitle: s.topicTitle, state: s.state, title: s.title, hook: s.hook, description: s.description,
    hashtags: s.hashtags, aiGenerated: s.aiGenerated, durationS: s.durationS ?? null, costUsd: s.costUsd, checks: s.checks, error: s.error ?? null, videoFile: s.videoFile ?? null,
    script: s.script ?? null, topic: s.topic ?? null,
  })))
}

export type ShortFilter = 'all' | 'unscheduled' | 'scheduled' | 'published' | 'attention'
export type ShortWithPost = GeneratedShort & { post: Post | null }

/** A post that still holds the short: anything except failed uploads and videos deleted on the platform. */
const holds = (p: Post) => p.status !== 'failed' && p.status !== 'deleted_on_platform'

/**
 * The account's shorts, newest first, each with the post that currently holds it (if any).
 * unscheduled = ready and no holding post; scheduled = holding post not yet public; published = holding post public;
 * attention = the short itself did not become ready.
 */
export async function listShorts(db: Db, accountId: string, opts: { filter?: ShortFilter; runId?: string } = {}): Promise<ShortWithPost[]> {
  // Both queries at once: each round trip to the database costs about 100 ms.
  const [rows, posts] = await Promise.all([
    db.select().from(generatedShorts)
      .where(opts.runId ? and(eq(generatedShorts.connectedAccountId, accountId), eq(generatedShorts.runId, opts.runId)) : eq(generatedShorts.connectedAccountId, accountId))
      .orderBy(sql`${generatedShorts.createdAt} desc, ${generatedShorts.topicTitle}`),
    listPosts(db, accountId),
  ])
  const byShort = new Map<string, Post>()
  for (const p of posts) if (p.generatedShortId && holds(p)) byShort.set(p.generatedShortId, p)
  const all = rows.map((s) => ({ ...s, post: byShort.get(s.id) ?? null }))
  switch (opts.filter ?? 'all') {
    case 'unscheduled': return all.filter((s) => s.state === 'ready' && !s.post)
    case 'scheduled': return all.filter((s) => s.post && s.post.status !== 'published')
    case 'published': return all.filter((s) => s.post?.status === 'published')
    case 'attention': return all.filter((s) => s.state !== 'ready')
    default: return all
  }
}

/** Who a short belongs to: a channel (its id), or a user while the short is a test short with no channel. */
export type ShortOwner = string | { userId: string }
export const shortOwnedBy = (o: ShortOwner) => (typeof o === 'string'
  ? eq(generatedShorts.connectedAccountId, o)
  : and(eq(generatedShorts.userId, o.userId), isNull(generatedShorts.connectedAccountId)))

export async function getShort(db: Db, owner: ShortOwner, shortId: string): Promise<GeneratedShort | undefined> {
  const [row] = await db.select().from(generatedShorts).where(and(eq(generatedShorts.id, shortId), shortOwnedBy(owner)))
  return row
}

export type DeleteShortResult = { ok: true; videoFile: string | null } | { ok: false; reason: 'not_found' | 'uploading' }

/**
 * Delete a generated short. Posts that never reached the platform (failed, or deleted there) go with it. Posts for a
 * video that is on the platform stay, so the user can still find and manage it. The caller removes the video file.
 */
export async function deleteShort(db: Db, accountId: string, shortId: string): Promise<DeleteShortResult> {
  if (!z.string().uuid().safeParse(shortId).success) return { ok: false, reason: 'not_found' }
  return db.transaction(async (tx) => {
    const mine = and(eq(generatedShorts.id, shortId), eq(generatedShorts.connectedAccountId, accountId))
    const [short] = await tx.select().from(generatedShorts).where(mine).for('update')
    if (!short) return { ok: false, reason: 'not_found' }
    const posts = await tx.select().from(scheduledPosts).where(eq(scheduledPosts.generatedShortId, shortId))
    if (posts.some((p) => p.status === 'uploading')) return { ok: false, reason: 'uploading' }
    // A queued post has not reached the platform, so it goes with its short.
    for (const p of posts) if (!holds(p) || p.status === 'queued') await tx.delete(scheduledPosts).where(eq(scheduledPosts.id, p.id))
    await tx.delete(generatedShorts).where(mine)
    return { ok: true, videoFile: short.videoFile }
  })
}

/**
 * Real money spent by this account's runs since `since` (sample runs cost nothing real and are ignored). Read from the run
 * history, not the shorts, so deleting a short cannot lower it and reopen the daily cap.
 */
export async function spentSince(db: Db, accountId: string, since: Date): Promise<number> {
  const [r] = await db.select({ usd: sql<number>`coalesce(sum(${pipelineRuns.costUsd}), 0)` }).from(pipelineRuns)
    .where(and(eq(pipelineRuns.connectedAccountId, accountId), eq(pipelineRuns.sample, false), gte(pipelineRuns.finishedAt, since)))
  return Number(r?.usd ?? 0)
}

// ── Pipeline run history ───────────────────────────────────────────────────────

export type PipelineRun = typeof pipelineRuns.$inferSelect
export type RunSummary = Omit<PipelineRun, 'profile' | 'result'>
export interface RunInput {
  id: string; /** The channel, or null for a test run (then `userId` is required). */ accountId: string | null; userId?: string; sample: boolean; status: 'running' | 'done' | 'failed'; error?: string
  profile: Record<string, unknown>; result: Record<string, unknown>
  topicCount: number; readyCount: number; shortCount: number; costUsd: number; startedAt: Date; finishedAt: Date
}

export async function saveRun(db: Db, r: RunInput): Promise<void> {
  const { accountId, userId, error, ...rest } = r
  if (!accountId && !userId) throw new Error('A run needs a channel or a user')
  const row = { ...rest, connectedAccountId: accountId, userId: accountId ? null : userId!, error: error ?? null }
  // The same row is written again as the run progresses; finishedAt is the time of the latest save until it ends.
  await db.insert(pipelineRuns).values(row).onConflictDoUpdate({
    target: pipelineRuns.id, set: row,
    setWhere: accountId ? eq(pipelineRuns.connectedAccountId, accountId) : and(isNull(pipelineRuns.connectedAccountId), eq(pipelineRuns.userId, userId!)),
  })
}

/** YouTube data about other channels may not be kept beyond 30 days: drop saved Explore evidence after that. */
export async function purgeOldResearch(db: Db, days = 30): Promise<void> {
  const before = new Date(Date.now() - days * 86400000).toISOString()
  await db.execute(sql`update pipeline_runs set result = result - 'research' where finished_at < ${before}::timestamptz and jsonb_exists(result, 'research')`)
}

/** Newest first, without the big result payload. */
export async function listRunSummaries(db: Db, accountId: string, limit = 50): Promise<RunSummary[]> {
  const rows = await db.select({
    id: pipelineRuns.id, connectedAccountId: pipelineRuns.connectedAccountId, userId: pipelineRuns.userId, sample: pipelineRuns.sample, status: pipelineRuns.status, error: pipelineRuns.error,
    topicCount: pipelineRuns.topicCount, readyCount: pipelineRuns.readyCount, shortCount: pipelineRuns.shortCount, costUsd: pipelineRuns.costUsd,
    startedAt: pipelineRuns.startedAt, finishedAt: pipelineRuns.finishedAt,
  }).from(pipelineRuns).where(eq(pipelineRuns.connectedAccountId, accountId)).orderBy(sql`${pipelineRuns.startedAt} desc`).limit(limit)
  return rows
}

export async function getRunRow(db: Db, accountId: string, runId: string): Promise<PipelineRun | undefined> {
  const [row] = await db.select().from(pipelineRuns).where(and(eq(pipelineRuns.id, runId), eq(pipelineRuns.connectedAccountId, accountId)))
  return row
}
