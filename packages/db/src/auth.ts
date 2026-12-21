import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, isNotNull } from 'drizzle-orm'
import type { Db } from './client'
import { addCredits } from './credits'
import { freeCreditGrants, sessions, users } from './schema'

export type User = typeof users.$inferSelect

export const SESSION_DAYS = 30
export const FREE_CREDIT_MICROS = 1_000_000
const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/**
 * The user for a verified Google identity. The very first Google sign-in takes over the earlier single local user
 * (`adoptEmail`), so channels, shorts and credits made before sign-in existed are not lost.
 */
export async function signInGoogle(db: Db, who: { sub: string; email: string; name: string }, adoptEmail?: string): Promise<User> {
  const set = { googleSub: who.sub, email: who.email, name: who.name }
  const [known] = await db.select().from(users).where(eq(users.googleSub, who.sub))
  if (known) {
    const [u] = await db.update(users).set({ name: who.name }).where(eq(users.id, known.id)).returning()
    return u!
  }
  const [sameEmail] = await db.select().from(users).where(eq(users.email, who.email))
  if (sameEmail) {
    const [u] = await db.update(users).set(set).where(eq(users.id, sameEmail.id)).returning()
    return u!
  }
  const [anySignedIn] = await db.select({ id: users.id }).from(users).where(isNotNull(users.googleSub)).limit(1)
  if (!anySignedIn && adoptEmail) {
    const [adopted] = await db.update(users).set(set).where(eq(users.email, adoptEmail)).returning()
    if (adopted) return adopted
  }
  const [u] = await db.insert(users).values(set).returning()
  return u!
}

/** Returns the cookie value; only its hash is stored. */
export async function createSession(db: Db, userId: string, now = new Date()): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  await db.insert(sessions).values({ tokenHash: hash(token), userId, expiresAt: new Date(now.getTime() + SESSION_DAYS * 86400_000) })
  return token
}

export async function sessionUser(db: Db, token: string, now = new Date()): Promise<User | undefined> {
  const [row] = await db.select().from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, now)))
  return row?.users
}

export async function destroySession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hash(token)))
}

/** 1 free credit: once per user and once per channel. True when it was granted now. */
export async function grantFreeCredit(db: Db, userId: string, platform: 'youtube' | 'instagram', externalId: string, reason = 'free_link'): Promise<boolean> {
  return db.transaction(async (tx) => {
    const added = await tx.insert(freeCreditGrants).values({ userId, platform, externalId }).onConflictDoNothing().returning({ id: freeCreditGrants.id })
    if (!added.length) return false
    await addCredits(tx as unknown as Db, userId, FREE_CREDIT_MICROS, reason)
    return true
  })
}

/**
 * The free credit given at sign-up: once per Google account and once per user (the same record also stops a linked
 * channel from giving a second one). True when it was granted now.
 */
export const grantSignupCredit = (db: Db, userId: string, googleSub: string): Promise<boolean> => grantFreeCredit(db, userId, 'youtube', `google:${googleSub}`, 'free_signup')

export async function setNotifyPrefs(db: Db, userId: string, prefs: { ready?: boolean; posted?: boolean }): Promise<void> {
  await db.update(users).set({ notifyPrefs: prefs }).where(eq(users.id, userId))
}

/** Removes the user and everything that hangs off them. The free-credit record stays, without the user. */
export async function deleteUser(db: Db, userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId))
}
