import { and, eq } from 'drizzle-orm'
import type { Db } from './client'
import { voiceSamples } from './schema'

export interface VoiceSample {
  audio: Uint8Array; mime: string; seconds: number; lang: 'en' | 'hi'; source: 'recorded' | 'uploaded'
  enabled: boolean; useWhere: string; consentAt: Date; createdAt: Date
}
/** What the Settings screen may see: everything but the audio itself. */
export type VoiceInfo = Omit<VoiceSample, 'audio'>

/** Longest note about where to use the voice. */
export const USE_WHERE_MAX = 300

/**
 * Saves a user's voice for one language, replacing an earlier one for that language. The on/off switch and the "where"
 * note are one setting for the user: a new row takes them from the rows the user already has (a first voice starts
 * switched on, with no note), so adding a second language never resets them.
 */
export async function saveVoiceSample(db: Db, userId: string, s: Pick<VoiceSample, 'audio' | 'mime' | 'seconds' | 'lang' | 'source' | 'consentAt'>): Promise<void> {
  const [existing] = await db.select({ enabled: voiceSamples.enabled, useWhere: voiceSamples.useWhere }).from(voiceSamples).where(eq(voiceSamples.userId, userId))
  const row = { audio: s.audio, mime: s.mime, seconds: s.seconds, source: s.source, consentAt: s.consentAt, createdAt: new Date() }
  await db.insert(voiceSamples).values({ userId, lang: s.lang, ...row, enabled: existing?.enabled ?? true, useWhere: existing?.useWhere ?? '' })
    .onConflictDoUpdate({ target: [voiceSamples.userId, voiceSamples.lang], set: row })
}

export async function getVoiceSample(db: Db, userId: string, lang: 'en' | 'hi'): Promise<VoiceSample | undefined> {
  const [r] = await db.select().from(voiceSamples).where(and(eq(voiceSamples.userId, userId), eq(voiceSamples.lang, lang)))
  return r
}

/** The user's saved voices, without the audio bytes (for the Settings screen): at most one per language. */
export async function listVoiceInfo(db: Db, userId: string): Promise<VoiceInfo[]> {
  return db.select({
    mime: voiceSamples.mime, seconds: voiceSamples.seconds, lang: voiceSamples.lang, source: voiceSamples.source, enabled: voiceSamples.enabled,
    useWhere: voiceSamples.useWhere, consentAt: voiceSamples.consentAt, createdAt: voiceSamples.createdAt,
  }).from(voiceSamples).where(eq(voiceSamples.userId, userId)).orderBy(voiceSamples.lang)
}

/** Switches the user's voice on or off and/or changes the "where" note, for every language. False when no voice is saved. */
export async function updateVoice(db: Db, userId: string, patch: { enabled?: boolean; useWhere?: string }): Promise<boolean> {
  const set: { enabled?: boolean; useWhere?: string } = {}
  if (patch.enabled !== undefined) set.enabled = patch.enabled
  if (patch.useWhere !== undefined) set.useWhere = patch.useWhere.trim().slice(0, USE_WHERE_MAX)
  if (!Object.keys(set).length) return (await listVoiceInfo(db, userId)).length > 0
  const rows = await db.update(voiceSamples).set(set).where(eq(voiceSamples.userId, userId)).returning({ lang: voiceSamples.lang })
  return rows.length > 0
}

/** Deletes one language's voice, or all of the user's voices when no language is given. */
export async function deleteVoiceSample(db: Db, userId: string, lang?: 'en' | 'hi'): Promise<void> {
  await db.delete(voiceSamples).where(lang ? and(eq(voiceSamples.userId, userId), eq(voiceSamples.lang, lang)) : eq(voiceSamples.userId, userId))
}
