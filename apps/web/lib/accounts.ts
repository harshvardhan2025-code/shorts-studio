import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AccountStore, StoredAccount } from '@shorts/accounts'
import { newKey, type ChannelInfo, type YtConfig } from '@shorts/accounts'
import {
  deleteAccount, disconnectAccount, ensureUser, getOwnedAccount, runMigrations, setAccountStatus, sharedDb, updateAccountInfo,
  updateTokens, upsertAccount, type Account, type AccountWithProfile,
} from '@shorts/db'
import type { AccountView } from '@/app/_lib/types'
import { and, eq } from 'drizzle-orm'
import { connectedAccounts } from '@shorts/db'

const dataDir = process.env.DATA_DIR ?? join(process.cwd(), 'data')

/** TOKEN_ENC_KEY from env; in dev we generate and keep one in data/ so linking works with zero setup. */
export function encKey(): string {
  if (process.env.TOKEN_ENC_KEY) return process.env.TOKEN_ENC_KEY
  const p = join(dataDir, 'dev-enc-key')
  if (!existsSync(p)) { mkdirSync(dataDir, { recursive: true }); writeFileSync(p, newKey()) }
  return readFileSync(p, 'utf8').trim()
}

export const redirectUri = () => process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:3100/api/oauth/youtube/callback'

export function youtubeConfig(): YtConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID, clientSecret = process.env.GOOGLE_CLIENT_SECRET
  return clientId && clientSecret ? { clientId, clientSecret, redirectUri: redirectUri() } : null
}

const g = globalThis as unknown as { __ready?: Promise<void>; __uid?: Promise<string> }

/** Migrations run once per server process, before the first query. */
export const dbReady = (): Promise<void> => (g.__ready ??= runMigrations(undefined, join(process.cwd(), 'packages/db/migrations')))

/**
 * The signed-in user. There is no sign-in yet (see docs/DEFERRED.md), so everything belongs to one local user.
 * Every route goes through here and every query is scoped by this id, so adding real auth later changes this one function.
 */
export async function currentUserId(): Promise<string> {
  await dbReady()
  return (g.__uid ??= ensureUser(sharedDb(), process.env.LOCAL_USER_EMAIL ?? 'local@dev').then((u) => u.id))
}

const toStored = (a: Account): StoredAccount => ({
  id: a.id, userId: a.userId, platform: a.platform, externalId: a.externalId, handle: a.handle, title: a.title,
  accessTokenEnc: a.accessTokenEnc, refreshTokenEnc: a.refreshTokenEnc, expiresAt: a.expiresAt ? a.expiresAt.getTime() : null,
  scopes: a.scopes, status: a.status, info: a.info as unknown as ChannelInfo, linkedAt: a.linkedAt.toISOString(),
})

/** Postgres-backed account store for the shared accounts code. */
export const dbStore: AccountStore = {
  async get(id) {
    const [a] = await sharedDb().select().from(connectedAccounts).where(eq(connectedAccounts.id, id))
    return a && toStored(a)
  },
  async find(userId, platform, externalId) {
    const [a] = await sharedDb().select().from(connectedAccounts)
      .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.platform, platform), eq(connectedAccounts.externalId, externalId)))
    return a && toStored(a)
  },
  async upsert(a) {
    const row = await upsertAccount(sharedDb(), {
      userId: a.userId, platform: a.platform, externalId: a.externalId, handle: a.handle, title: a.title,
      accessTokenEnc: a.accessTokenEnc!, refreshTokenEnc: a.refreshTokenEnc!, expiresAt: new Date(a.expiresAt!), scopes: a.scopes,
      info: a.info as unknown as Record<string, unknown>,
    })
    return toStored(row)
  },
  updateTokens: (id, t) => updateTokens(sharedDb(), id, { accessTokenEnc: t.accessTokenEnc, expiresAt: new Date(t.expiresAt) }),
  setStatus: (id, s) => setAccountStatus(sharedDb(), id, s),
  updateInfo: (id, p) => updateAccountInfo(sharedDb(), id, { info: p.info as unknown as Record<string, unknown>, title: p.title, handle: p.handle }),
  disconnect: (id) => disconnectAccount(sharedDb(), id),
}

export const deps = (cfg: YtConfig) => ({ cfg, store: dbStore, key: encKey() })

/** The account, only if it belongs to the current user. Routes use this for every `[id]`. */
export async function ownedAccount(id: string) {
  const uid = await currentUserId()
  return { uid, account: await getOwnedAccount(sharedDb(), uid, id) }
}
export { deleteAccount }

/** Browser-safe view of an account and its profile: no tokens, no embedding, dates as strings. */
export function toView(a: AccountWithProfile) {
  const { embedding: _e, ...profile } = a.profile
  return {
    id: a.id, platform: a.platform, title: a.title, handle: a.handle, status: a.status,
    info: a.info as unknown as AccountView['info'], linkedAt: a.linkedAt.toISOString(),
    profile: { ...profile, schedule: profile.schedule as AccountView['profile']['schedule'] },
  }
}

/** The signed-in user (local stub until real auth): email, plan and credits for the account level of the UI. */
export async function currentUser() {
  await dbReady()
  const u = await ensureUser(sharedDb(), process.env.LOCAL_USER_EMAIL ?? 'local@dev')
  return { id: u.id, email: u.email, plan: u.plan, credits: u.creditsBalance, createdAt: u.createdAt.toISOString() }
}
