import { decrypt, encrypt } from './crypto'
import type { AccountStore, StoredAccount } from './store'
import {
  ReconnectNeeded, exchangeCode, fetchChannel, refreshAccessToken, revokeToken, type YtConfig,
} from './youtube'

type Fetch = typeof fetch
export interface Deps { cfg: YtConfig; store: AccountStore; key: string; f?: Fetch; now?: () => number }

/** Finish the OAuth flow for `userId`: exchange the code, read the channel, store encrypted tokens. */
export async function linkYoutube(code: string, userId: string, d: Deps): Promise<StoredAccount> {
  const f = d.f ?? fetch
  const tokens = await exchangeCode(d.cfg, code, f, d.now?.())
  const info = await fetchChannel(tokens.accessToken, f)
  const existing = await d.store.find(userId, 'youtube', info.id)
  // An old token saved under another TOKEN_ENC_KEY cannot be read; that is fine when Google sends a new one.
  let keptRefresh: string | undefined
  try { keptRefresh = existing?.refreshTokenEnc ? decrypt(existing.refreshTokenEnc, d.key) : undefined } catch { keptRefresh = undefined }
  const refresh = tokens.refreshToken ?? keptRefresh
  if (!refresh) {
    throw new Error('Google did not return a refresh token. Remove this app at myaccount.google.com/permissions and connect again.')
  }
  return d.store.upsert({
    userId, platform: 'youtube', externalId: info.id, handle: info.handle, title: info.title,
    accessTokenEnc: encrypt(tokens.accessToken, d.key), refreshTokenEnc: encrypt(refresh, d.key),
    expiresAt: tokens.expiresAt, scopes: tokens.scopes, info,
  })
}

async function load(d: Deps, accountId: string): Promise<StoredAccount> {
  const a = await d.store.get(accountId)
  if (!a) throw new Error('Account not found')
  return a
}

/** A valid access token, refreshed if it expires within 60 s. Flags reconnect_needed on revoked access. */
export async function getYoutubeAccessToken(d: Deps, accountId: string): Promise<string> {
  const a = await load(d, accountId)
  if (a.status !== 'connected' || !a.accessTokenEnc || !a.refreshTokenEnc) throw new ReconnectNeeded('YouTube needs to be reconnected')
  const now = d.now?.() ?? Date.now()
  // A token saved under another TOKEN_ENC_KEY (for example connected on a laptop, used on a server) cannot be read: ask to reconnect.
  const read = async (enc: string) => {
    try { return decrypt(enc, d.key) } catch {
      await d.store.setStatus(a.id, 'reconnect_needed')
      throw new ReconnectNeeded('The saved YouTube link cannot be read with this server\'s key')
    }
  }
  if (a.expiresAt && a.expiresAt - now > 60_000) return read(a.accessTokenEnc)
  try {
    const r = await refreshAccessToken(d.cfg, await read(a.refreshTokenEnc), d.f ?? fetch, now)
    await d.store.updateTokens(a.id, { accessTokenEnc: encrypt(r.accessToken, d.key), expiresAt: r.expiresAt })
    return r.accessToken
  } catch (e) {
    if (e instanceof ReconnectNeeded) await d.store.setStatus(a.id, 'reconnect_needed')
    throw e
  }
}

/** Re-read channel stats (subscribers, videos, views). */
export async function refreshYoutubeInfo(d: Deps, accountId: string): Promise<StoredAccount> {
  const token = await getYoutubeAccessToken(d, accountId)
  try {
    const info = await fetchChannel(token, d.f ?? fetch)
    await d.store.updateInfo(accountId, { info, title: info.title, handle: info.handle })
    return load(d, accountId)
  } catch (e) {
    if (e instanceof ReconnectNeeded) await d.store.setStatus(accountId, 'reconnect_needed')
    throw e
  }
}

/** Revoke at Google, wipe our copy of the tokens. The account row and its profile are kept. */
export async function disconnectYoutube(d: Deps, accountId: string): Promise<void> {
  const a = await d.store.get(accountId)
  // Revoking at Google is best effort: a token that cannot be read (another key) or a failed call must not block disconnecting.
  if (a?.refreshTokenEnc) { try { await revokeToken(decrypt(a.refreshTokenEnc, d.key), d.f ?? fetch) } catch { /* nothing to revoke */ } }
  if (a) await d.store.disconnect(accountId)
}

/** What the browser may see: never any token material. */
export const publicView = (a: StoredAccount) => ({
  id: a.id, platform: a.platform, externalId: a.externalId, handle: a.handle, title: a.title, status: a.status,
  scopes: a.scopes, info: a.info, linkedAt: a.linkedAt,
})
