import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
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
    // Google has verified this email, so a password someone set for it earlier is dropped (nobody can pre-claim an address).
    const [u] = await db.update(users).set({ ...set, passwordHash: null }).where(eq(users.id, sameEmail.id)).returning()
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

const hashPassword = (password: string) => { const salt = randomBytes(16); return `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}` }
function passwordMatches(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':')
  if (!salt || !key) return false
  const want = Buffer.from(key, 'hex'), got = scryptSync(password, Buffer.from(salt, 'hex'), 64)
  return want.length === got.length && timingSafeEqual(want, got)
}
const DUMMY_HASH = hashPassword('not-a-real-password')

export const MIN_PASSWORD = 8
export const normalizeEmail = (email: string) => email.trim().toLowerCase()
const EXISTS = 'An account with this email already exists. Log in, or use Google if you signed up with it.'

export type PasswordResult = { ok: true; user: User } | { ok: false; error: string }

/** New account with email + password; the name is optional. The email is not verified, so no free credit is given for it. */
export async function signUpPassword(db: Db, input: { email: string; password: string; name?: string }): Promise<PasswordResult> {
  const email = normalizeEmail(input.email)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { ok: false, error: 'Enter a valid email address.' }
  if (input.password.length < MIN_PASSWORD) return { ok: false, error: `Use at least ${MIN_PASSWORD} characters for the password.` }
  if (input.password.length > 200) return { ok: false, error: 'That password is too long.' }
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email))
  if (taken) return { ok: false, error: EXISTS }
  const [user] = await db.insert(users).values({ email, name: (input.name ?? '').trim().slice(0, 80), passwordHash: hashPassword(input.password) }).onConflictDoNothing().returning()
  return user ? { ok: true, user } : { ok: false, error: EXISTS }
}

export async function signInPassword(db: Db, input: { email: string; password: string }): Promise<PasswordResult> {
  const [user] = await db.select().from(users).where(eq(users.email, normalizeEmail(input.email)))
  // One hash check always runs, so an unknown email takes as long as a wrong password.
  const ok = passwordMatches(input.password, user?.passwordHash ?? DUMMY_HASH)
  return user && user.passwordHash && ok ? { ok: true, user } : { ok: false, error: 'Wrong email or password.' }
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

/** Pro shorts are for paid accounts only. There are no payments yet, so the plan is set to 'paid' by hand (docs/database.md). */
export async function isPaidUser(db: Db, userId: string): Promise<boolean> {
  const [u] = await db.select({ plan: users.plan }).from(users).where(eq(users.id, userId))
  return u?.plan === 'paid'
}

export async function setNotifyPrefs(db: Db, userId: string, prefs: { ready?: boolean; posted?: boolean }): Promise<void> {
  await db.update(users).set({ notifyPrefs: prefs }).where(eq(users.id, userId))
}

/** Removes the user and everything that hangs off them. The free-credit record stays, without the user. */
export async function deleteUser(db: Db, userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId))
}
