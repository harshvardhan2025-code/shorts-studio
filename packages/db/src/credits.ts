import { and, desc, eq, gte, sql, type SQL } from 'drizzle-orm'
import type { UsageItem } from '@shorts/core'
import type { Db } from './client'
import { connectedAccounts, creditLedger, usageEvents } from './schema'

/**
 * Usage-based credits: 1 credit = $1 = 1,000,000 micro-dollars. Every paid call is a usage event; the ledger debits
 * it once. Balance = sum of the ledger. All queries are scoped by user id.
 */
export interface UsageRecord extends UsageItem { shortKey?: string; shortTitle?: string; ok: boolean }

const micros = (usd: number) => Math.round(usd * 1e6)
const num = (v: unknown) => Number(v ?? 0)

/**
 * Save paid calls and charge new ones. Safe to call again with the same items (the pipeline saves at every step):
 * a known call is only updated (its ok flag), never charged twice. Returns micro-credits charged by this call.
 */
export async function recordUsage(db: Db, userId: string, ctx: { accountId?: string; runId?: string }, items: UsageRecord[], multiplier = 1): Promise<number> {
  if (!items.length) return 0
  return db.transaction(async (tx) => {
    const rows = items.map((u) => {
      const cost = micros(u.costUsd)
      return {
        id: u.id, userId, connectedAccountId: ctx.accountId ?? null, runId: ctx.runId ?? null, shortKey: u.shortKey ?? null, shortTitle: u.shortTitle ?? null,
        step: u.step, provider: u.provider, model: u.model, units: u.units, unit: u.unit, unitPriceUsd: u.unitPriceUsd,
        costMicros: cost, multiplier, creditsMicros: Math.round(cost * multiplier), ok: u.ok,
      }
    })
    // xmax = 0 only for rows this statement inserted, so updates of known calls are not charged again.
    const saved = await tx.insert(usageEvents).values(rows)
      .onConflictDoUpdate({ target: usageEvents.id, set: { ok: sql`excluded.ok` }, setWhere: eq(usageEvents.userId, userId) })
      .returning({ id: usageEvents.id, credits: usageEvents.creditsMicros, inserted: sql<boolean>`(xmax = 0)` })
    const fresh = saved.filter((r) => r.inserted)
    if (fresh.length) {
      await tx.insert(creditLedger).values(fresh.map((r) => ({ userId, deltaMicros: -r.credits, reason: 'usage', usageEventId: r.id }))).onConflictDoNothing()
    }
    return fresh.reduce((a, r) => a + r.credits, 0)
  })
}

export async function addCredits(db: Db, userId: string, deltaMicros: number, reason = 'top_up'): Promise<void> {
  await db.insert(creditLedger).values({ userId, deltaMicros, reason })
}

export async function creditBalance(db: Db, userId: string): Promise<number> {
  const [r] = await db.select({ b: sql`coalesce(sum(${creditLedger.deltaMicros}), 0)` }).from(creditLedger).where(eq(creditLedger.userId, userId))
  return num(r?.b)
}

export interface UsageReport {
  balanceMicros: number
  spent: { todayMicros: number; d7Micros: number; d30Micros: number }
  /** How many shorts had paid work in each period. */
  shorts: { today: number; d7: number; d30: number }
  byDay: { day: string; step: string; creditsMicros: number }[]
  byModel: { provider: string; model: string; unit: string; unitPriceUsd: number; calls: number; units: number; costMicros: number; creditsMicros: number; failed: number }[]
  byRun: { runId: string; accountId: string | null; accountTitle: string | null; startedAt: string; shorts: number; calls: number; failed: number; creditsMicros: number }[]
}

/** Spend for the Usage page. `days` bounds the tables and chart; the spent tiles always cover today, 7 and 30 days. */
export async function usageReport(db: Db, userId: string, o: { days: number; accountId?: string; tz?: string; now?: Date }): Promise<UsageReport> {
  const tz = o.tz ?? 'UTC'
  const now = o.now ?? new Date()
  const since = (days: number) => new Date(now.getTime() - days * 86400000)
  const mine: SQL[] = [eq(usageEvents.userId, userId)]
  if (o.accountId) mine.push(eq(usageEvents.connectedAccountId, o.accountId))
  const inRange = and(...mine, gte(usageEvents.createdAt, since(o.days)))
  const credits = sql`coalesce(sum(${usageEvents.creditsMicros}), 0)`
  const today = sql`(${usageEvents.createdAt} at time zone ${tz})::date = (now() at time zone ${tz})::date`

  const [tiles] = await db.select({
    today: sql`coalesce(sum(${usageEvents.creditsMicros}) filter (where ${today}), 0)`,
    d7: sql`coalesce(sum(${usageEvents.creditsMicros}) filter (where ${usageEvents.createdAt} >= ${since(7).toISOString()}::timestamptz), 0)`,
    d30: sql`coalesce(sum(${usageEvents.creditsMicros}) filter (where ${usageEvents.createdAt} >= ${since(30).toISOString()}::timestamptz), 0)`,
    shortsToday: sql`count(distinct (${usageEvents.runId}, ${usageEvents.shortKey})) filter (where ${usageEvents.shortKey} is not null and ${today})`,
    shorts7: sql`count(distinct (${usageEvents.runId}, ${usageEvents.shortKey})) filter (where ${usageEvents.shortKey} is not null and ${usageEvents.createdAt} >= ${since(7).toISOString()}::timestamptz)`,
    shorts30: sql`count(distinct (${usageEvents.runId}, ${usageEvents.shortKey})) filter (where ${usageEvents.shortKey} is not null and ${usageEvents.createdAt} >= ${since(30).toISOString()}::timestamptz)`,
  }).from(usageEvents).where(and(...mine))

  const dayExpr = sql<string>`to_char(${usageEvents.createdAt} at time zone ${tz}, 'YYYY-MM-DD')`
  const byDay = await db.select({ day: dayExpr, step: usageEvents.step, c: credits }).from(usageEvents).where(inRange)
    // By position: the time zone is a bound parameter, so repeating the expression would not match it.
    .groupBy(sql`1`, sql`2`).orderBy(sql`1`)

  const byModel = await db.select({
    provider: usageEvents.provider, model: usageEvents.model, unit: usageEvents.unit,
    unitPriceUsd: sql`max(${usageEvents.unitPriceUsd})`, calls: sql`count(*)`, units: sql`coalesce(sum(${usageEvents.units}), 0)`,
    cost: sql`coalesce(sum(${usageEvents.costMicros}), 0)`, c: credits, failed: sql`count(*) filter (where not ${usageEvents.ok})`,
  }).from(usageEvents).where(inRange).groupBy(usageEvents.provider, usageEvents.model, usageEvents.unit).orderBy(desc(credits))

  const byRun = await db.select({
    runId: usageEvents.runId, accountId: usageEvents.connectedAccountId, accountTitle: sql<string | null>`max(${connectedAccounts.title})`,
    startedAt: sql<string>`min(${usageEvents.createdAt})`, shorts: sql`count(distinct ${usageEvents.shortKey})`, calls: sql`count(*)`,
    failed: sql`count(*) filter (where not ${usageEvents.ok})`, c: credits,
  }).from(usageEvents).leftJoin(connectedAccounts, eq(connectedAccounts.id, usageEvents.connectedAccountId))
    .where(and(inRange, sql`${usageEvents.runId} is not null`)).groupBy(usageEvents.runId, usageEvents.connectedAccountId)
    .orderBy(sql`min(${usageEvents.createdAt}) desc`).limit(100)

  return {
    balanceMicros: await creditBalance(db, userId),
    spent: { todayMicros: num(tiles?.today), d7Micros: num(tiles?.d7), d30Micros: num(tiles?.d30) },
    shorts: { today: num(tiles?.shortsToday), d7: num(tiles?.shorts7), d30: num(tiles?.shorts30) },
    byDay: byDay.map((r) => ({ day: r.day, step: r.step, creditsMicros: num(r.c) })),
    byModel: byModel.map((r) => ({
      provider: r.provider, model: r.model, unit: r.unit, unitPriceUsd: num(r.unitPriceUsd), calls: num(r.calls), units: num(r.units),
      costMicros: num(r.cost), creditsMicros: num(r.c), failed: num(r.failed),
    })),
    byRun: byRun.map((r) => ({
      runId: r.runId!, accountId: r.accountId, accountTitle: r.accountTitle, startedAt: new Date(r.startedAt).toISOString(),
      shorts: num(r.shorts), calls: num(r.calls), failed: num(r.failed), creditsMicros: num(r.c),
    })),
  }
}

/** One run's spend per short and step ("discover" rows have no short). */
export async function runUsage(db: Db, userId: string, runId: string) {
  const rows = await db.select({
    shortKey: usageEvents.shortKey, shortTitle: usageEvents.shortTitle, step: usageEvents.step,
    calls: sql`count(*)`, c: sql`coalesce(sum(${usageEvents.creditsMicros}), 0)`, failed: sql`count(*) filter (where not ${usageEvents.ok})`,
  }).from(usageEvents).where(and(eq(usageEvents.userId, userId), eq(usageEvents.runId, runId)))
    .groupBy(usageEvents.shortKey, usageEvents.shortTitle, usageEvents.step).orderBy(usageEvents.shortKey, usageEvents.step)
  return rows.map((r) => ({ shortKey: r.shortKey, shortTitle: r.shortTitle, step: r.step, calls: num(r.calls), creditsMicros: num(r.c), failed: num(r.failed) }))
}
