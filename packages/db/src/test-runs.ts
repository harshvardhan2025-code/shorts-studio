import { and, eq, gte, isNull, sql } from 'drizzle-orm'
import type { Db } from './client'
import { generatedShorts, pipelineRuns } from './schema'
import type { PipelineRun, RunSummary, ShortWithPost } from './repos'

/**
 * Test runs: made before any channel is linked, from today's trends, so they belong to the user and not a channel.
 * The user can watch and download them. When the first channel is linked they move to it (`adoptTestWork`).
 */
const mineShort = (userId: string) => and(eq(generatedShorts.userId, userId), isNull(generatedShorts.connectedAccountId))
const mineRun = (userId: string) => and(eq(pipelineRuns.userId, userId), isNull(pipelineRuns.connectedAccountId))

/** The user's test shorts, newest first (no post can exist yet, so `post` is always null). */
export async function listTestShorts(db: Db, userId: string, opts: { runId?: string } = {}): Promise<ShortWithPost[]> {
  const rows = await db.select().from(generatedShorts)
    .where(opts.runId ? and(mineShort(userId), eq(generatedShorts.runId, opts.runId)) : mineShort(userId))
    .orderBy(sql`${generatedShorts.createdAt} desc, ${generatedShorts.topicTitle}`)
  return rows.map((s) => ({ ...s, post: null }))
}

export async function listTestRunSummaries(db: Db, userId: string, limit = 20): Promise<RunSummary[]> {
  return db.select({
    id: pipelineRuns.id, connectedAccountId: pipelineRuns.connectedAccountId, userId: pipelineRuns.userId, sample: pipelineRuns.sample, status: pipelineRuns.status, error: pipelineRuns.error,
    topicCount: pipelineRuns.topicCount, readyCount: pipelineRuns.readyCount, shortCount: pipelineRuns.shortCount, costUsd: pipelineRuns.costUsd,
    startedAt: pipelineRuns.startedAt, finishedAt: pipelineRuns.finishedAt,
  }).from(pipelineRuns).where(mineRun(userId)).orderBy(sql`${pipelineRuns.startedAt} desc`).limit(limit)
}

export async function getTestRunRow(db: Db, userId: string, runId: string): Promise<PipelineRun | undefined> {
  const [row] = await db.select().from(pipelineRuns).where(and(eq(pipelineRuns.id, runId), mineRun(userId)))
  return row
}

/** Real money this user's test runs spent since `since` (sample runs cost nothing real). Used for the daily limit. */
export async function spentSinceByUser(db: Db, userId: string, since: Date): Promise<number> {
  const [r] = await db.select({ usd: sql<number>`coalesce(sum(${pipelineRuns.costUsd}), 0)` }).from(pipelineRuns)
    .where(and(mineRun(userId), eq(pipelineRuns.sample, false), gte(pipelineRuns.finishedAt, since)))
  return Number(r?.usd ?? 0)
}

/** Moves every test run and test short of the user to a channel. They stay in their runs; only the owner changes. */
export async function adoptTestWork(db: Db, userId: string, accountId: string): Promise<{ shorts: number; runs: number }> {
  return db.transaction(async (tx) => {
    const shorts = await tx.update(generatedShorts).set({ connectedAccountId: accountId, userId: null }).where(mineShort(userId)).returning({ id: generatedShorts.id })
    const runs = await tx.update(pipelineRuns).set({ connectedAccountId: accountId, userId: null }).where(mineRun(userId)).returning({ id: pipelineRuns.id })
    return { shorts: shorts.length, runs: runs.length }
  })
}
