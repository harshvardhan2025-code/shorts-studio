import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cache } from 'react'
import { fromRoot } from '@shorts/core/paths'
import type { AccountStore, StoredAccount } from '@shorts/accounts'
import { newKey, type ChannelInfo, type YtConfig } from '@shorts/accounts'
import {
  deleteAccount, disconnectAccount, getOwnedAccount, listAccounts, setAccountStatus, sharedDb, updateAccountInfo,
  updateTokens, upsertAccount, type Account, type AccountWithProfile,
} from '@shorts/db'
import type { AccountView } from '@/app/_lib/types'
import { and, eq } from 'drizzle-orm'
import { currentUserId } from './session'
import { connectedAccounts } from '@shorts/db'

const dataDir = fromRoot(process.env.DATA_DIR ?? 'data')

/** TOKEN_ENC_KEY from env; in dev we generate and keep one in data/ so linking works with zero setup. */
export function encKey(): string {
  if (process.env.TOKEN_ENC_KEY) return process.env.TOKEN_ENC_KEY
  // A key made on the server would be lost with its disk, and every linked channel would have to be reconnected.
  if (process.env.NODE_ENV === 'production') throw new Error('TOKEN_ENC_KEY must be set on a server.')
  const p = join(dataDir, 'dev-enc-key')
  if (!existsSync(p)) { mkdirSync(dataDir, { recursive: true }); writeFileSync(p, newKey()) }
  return readFileSync(p, 'utf8').trim()
}

export const redirectUri = () => process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:3100/api/oauth/youtube/callback'

export function youtubeConfig(): YtConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID, clientSecret = process.env.GOOGLE_CLIENT_SECRET
  return clientId && clientSecret ? { clientId, clientSecret, redirectUri: redirectUri() } : null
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

/** The user's channels, asked once per page render (the layout and the page both need them). */
export const accountsOf = cache((uid: string) => listAccounts(sharedDb(), uid))

/** The account, only if it belongs to the current user. Routes use this for every `[id]`. */
export const ownedAccount = cache(async (id: string) => {
  const uid = await currentUserId()
  return { uid, account: await getOwnedAccount(sharedDb(), uid, id) }
})
export { deleteAccount }
export { currentUser, currentUserId } from './session'
export { dbReady } from './ready'

/** Browser-safe view of an account and its profile: no tokens, no embedding, dates as strings. */
export function toView(a: AccountWithProfile) {
  const { embedding: _e, ...profile } = a.profile
  return {
    id: a.id, platform: a.platform, title: a.title, handle: a.handle, status: a.status,
    info: a.info as unknown as AccountView['info'], linkedAt: a.linkedAt.toISOString(),
    profile: { ...profile, schedule: profile.schedule as AccountView['profile']['schedule'] },
  }
}
