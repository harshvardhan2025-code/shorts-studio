import { and, eq, sql } from 'drizzle-orm'
import { ShortSettingsInputSchema, type ShortSettingsInput } from '@shorts/core'
import type { Db } from './client'
import { channelProfiles, connectedAccounts, userSettings } from './schema'

/** Saved settings are read leniently: a field that no longer validates is dropped, never an error. */
export function readSettings(raw: unknown): ShortSettingsInput {
  const out: Record<string, unknown> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [key, schema] of Object.entries(ShortSettingsInputSchema.shape)) {
    const v = (raw as Record<string, unknown>)[key]
    if (v === undefined) continue
    const ok = schema.safeParse(v)
    if (ok.success && ok.data !== undefined) out[key] = ok.data
  }
  return out as ShortSettingsInput
}

/** The settings a channel starts runs from, or undefined when the channel is not this user's. */
export async function getChannelDefaults(db: Db, userId: string, accountId: string): Promise<ShortSettingsInput | undefined> {
  const [row] = await db.select({ s: channelProfiles.defaultSettings }).from(channelProfiles)
    .innerJoin(connectedAccounts, eq(connectedAccounts.id, channelProfiles.connectedAccountId))
    .where(and(eq(channelProfiles.connectedAccountId, accountId), eq(connectedAccounts.userId, userId)))
  return row ? readSettings(row.s) : undefined
}

/** Replaces a channel's default settings. False when the channel is not this user's. */
export async function setChannelDefaults(db: Db, userId: string, accountId: string, settings: unknown): Promise<boolean> {
  const clean = readSettings(ShortSettingsInputSchema.parse(settings))
  const rows = await db.update(channelProfiles).set({ defaultSettings: clean, updatedAt: new Date() })
    .where(and(
      eq(channelProfiles.connectedAccountId, accountId),
      sql`exists (select 1 from ${connectedAccounts} where ${connectedAccounts.id} = ${channelProfiles.connectedAccountId} and ${connectedAccounts.userId} = ${userId})`,
    )).returning({ id: channelProfiles.id })
  return rows.length > 0
}

/** What the user chose in their last run (empty before the first). */
export async function getLastSettings(db: Db, userId: string): Promise<ShortSettingsInput> {
  const [row] = await db.select({ s: userSettings.lastSettings }).from(userSettings).where(eq(userSettings.userId, userId))
  return readSettings(row?.s)
}

/** Remembers a run's settings for the user. */
export async function saveLastSettings(db: Db, userId: string, settings: ShortSettingsInput): Promise<void> {
  const clean = readSettings(settings)
  await db.insert(userSettings).values({ userId, lastSettings: clean })
    .onConflictDoUpdate({ target: userSettings.userId, set: { lastSettings: clean, updatedAt: new Date() } })
}
