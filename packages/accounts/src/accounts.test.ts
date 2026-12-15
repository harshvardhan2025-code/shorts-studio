import { describe, it, expect, beforeEach } from 'vitest'
import {
  encrypt, decrypt, newKey, sameState, buildAuthUrl, MemoryAccountStore, linkYoutube, getYoutubeAccessToken,
  refreshYoutubeInfo, disconnectYoutube, publicView, ReconnectNeeded, YT_SCOPES, uploadYoutubeVideo, fetchVideoStatuses, type YtConfig,
} from './index'

const cfg: YtConfig = { clientId: 'cid', clientSecret: 'sec', redirectUri: 'http://localhost:3100/api/oauth/youtube/callback' }
const key = newKey()
const CHANNEL = { items: [{ id: 'UC1', snippet: { title: 'My Chan', customUrl: '@mychan', thumbnails: { default: { url: 'http://img' } } }, statistics: { subscriberCount: '120', videoCount: '9', viewCount: '4500' } }] }

type Handler = (url: string, init?: RequestInit) => { status?: number; body: unknown }
const fakeFetch = (h: Handler, calls: string[] = []) =>
  (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push(String(url))
    const r = h(String(url), init)
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 })
  }) as typeof fetch

let store: MemoryAccountStore
const U = 'user-1'
beforeEach(() => { store = new MemoryAccountStore() })
const first = () => [...store.rows.values()][0]!

describe('crypto', () => {
  it('round-trips and uses a fresh IV each time', () => {
    const a = encrypt('secret', key), b = encrypt('secret', key)
    expect(a).not.toBe(b)
    expect(decrypt(a, key)).toBe('secret')
  })
  it('rejects tampering and the wrong key', () => {
    const enc = Buffer.from(encrypt('secret', key), 'base64'); enc[30] ^= 1
    expect(() => decrypt(enc.toString('base64'), key)).toThrow()
    expect(() => decrypt(encrypt('secret', key), newKey())).toThrow()
    expect(() => encrypt('x', 'short')).toThrow(/32 bytes/)
  })
  it('compares OAuth state safely', () => {
    expect(sameState('abc', 'abc')).toBe(true)
    expect(sameState('abc', 'abd')).toBe(false)
    expect(sameState(undefined, 'abc')).toBe(false)
  })
})

describe('auth url', () => {
  it('asks for offline access, consent and both YouTube scopes', () => {
    const u = new URL(buildAuthUrl(cfg, 'st8'))
    expect(u.searchParams.get('access_type')).toBe('offline')
    expect(u.searchParams.get('prompt')).toBe('consent')
    expect(u.searchParams.get('state')).toBe('st8')
    expect(u.searchParams.get('redirect_uri')).toBe(cfg.redirectUri)
    for (const s of YT_SCOPES) expect(u.searchParams.get('scope')).toContain(s)
  })
})

const happy: Handler = (url) => url.includes('oauth2.googleapis.com/token')
  ? { body: { access_token: 'AT', refresh_token: 'RT', expires_in: 3600, scope: YT_SCOPES.join(' ') } }
  : { body: CHANNEL }
const noRefresh = fakeFetch((u) => u.includes('token') ? { body: { access_token: 'AT2', expires_in: 3600 } } : { body: CHANNEL })
const D = (extra: Record<string, unknown> = {}) => ({ cfg, store, key, ...extra })

describe('linking', () => {
  it('stores encrypted tokens and channel info; browser view has no tokens', async () => {
    const a = await linkYoutube('code', U, D({ f: fakeFetch(happy) }))
    expect(a).toMatchObject({ userId: U, platform: 'youtube', externalId: 'UC1', status: 'connected' })
    expect(a.info).toMatchObject({ id: 'UC1', title: 'My Chan', subscribers: 120, videos: 9, views: 4500 })
    const raw = JSON.stringify([...store.rows.values()])
    expect(raw).not.toContain('"AT"'); expect(raw).not.toContain('"RT"')
    expect(decrypt(first().refreshTokenEnc!, key)).toBe('RT')
    expect(JSON.stringify(publicView(a))).not.toMatch(/Enc|AT|RT"/)
  })
  it('explains a missing refresh token', async () => {
    await expect(linkYoutube('code', U, D({ f: noRefresh }))).rejects.toThrow(/refresh token/)
  })
  it('keeps the old refresh token when relinking without a new one, and reuses the same account', async () => {
    const a = await linkYoutube('c', U, D({ f: fakeFetch(happy) }))
    const b = await linkYoutube('c', U, D({ f: noRefresh }))
    expect(b.id).toBe(a.id)
    expect(store.rows.size).toBe(1)
    expect(decrypt(first().refreshTokenEnc!, key)).toBe('RT')
  })
  it('one user can link two channels; they are separate accounts', async () => {
    const two = fakeFetch((u) => u.includes('token') ? happy(u) : { body: { items: [{ ...CHANNEL.items[0], id: 'UC2' }] } })
    const a = await linkYoutube('c', U, D({ f: fakeFetch(happy) }))
    const b = await linkYoutube('c', U, D({ f: two }))
    expect(b.id).not.toBe(a.id)
    expect(store.rows.size).toBe(2)
  })
  it('two users linking the same channel get separate accounts', async () => {
    const a = await linkYoutube('c', 'u1', D({ f: fakeFetch(happy) }))
    const b = await linkYoutube('c', 'u2', D({ f: fakeFetch(happy) }))
    expect(b.id).not.toBe(a.id)
  })
  it('reports a Google account with no channel', async () => {
    const f = fakeFetch((u) => u.includes('token') ? happy(u) : { body: { items: [] } })
    await expect(linkYoutube('c', U, D({ f }))).rejects.toThrow(/no YouTube channel/)
    expect(store.rows.size).toBe(0)
  })
  it('surfaces a rejected code', async () => {
    const f = fakeFetch(() => ({ status: 400, body: { error: 'invalid_grant', error_description: 'Bad code' } }))
    await expect(linkYoutube('bad', U, D({ f }))).rejects.toThrow(/Bad code/)
  })
})

describe('access token lifecycle', () => {
  it('reuses a fresh token without calling Google', async () => {
    const a = await linkYoutube('c', U, D({ f: fakeFetch(happy) }))
    const calls: string[] = []
    expect(await getYoutubeAccessToken(D({ f: fakeFetch(happy, calls) }), a.id)).toBe('AT')
    expect(calls).toHaveLength(0)
  })
  it('refreshes an expiring token and saves it', async () => {
    const a = await linkYoutube('c', U, D({ f: fakeFetch(happy), now: () => 0 }))
    const f = fakeFetch(() => ({ body: { access_token: 'AT2', expires_in: 3600 } }))
    expect(await getYoutubeAccessToken(D({ f, now: () => 3_590_000 }), a.id)).toBe('AT2')
    expect(decrypt(first().accessTokenEnc!, key)).toBe('AT2')
  })
  it('flips to reconnect_needed when access was revoked (invalid_grant)', async () => {
    const a = await linkYoutube('c', U, D({ f: fakeFetch(happy), now: () => 0 }))
    const f = fakeFetch(() => ({ status: 400, body: { error: 'invalid_grant' } }))
    await expect(getYoutubeAccessToken(D({ f, now: () => 4_000_000 }), a.id)).rejects.toBeInstanceOf(ReconnectNeeded)
    expect(first().status).toBe('reconnect_needed')
    await expect(getYoutubeAccessToken(D(), a.id)).rejects.toBeInstanceOf(ReconnectNeeded)
  })
  it('refreshes channel stats', async () => {
    const a = await linkYoutube('c', U, D({ f: fakeFetch(happy) }))
    const f = fakeFetch(() => ({ body: { items: [{ ...CHANNEL.items[0], statistics: { subscriberCount: '200', videoCount: '10', viewCount: '5000' } }] } }))
    expect((await refreshYoutubeInfo(D({ f }), a.id)).info.subscribers).toBe(200)
  })
  it('hides subscriber count when the channel hides it', async () => {
    const f = fakeFetch((u) => u.includes('token') ? happy(u) : { body: { items: [{ ...CHANNEL.items[0], statistics: { hiddenSubscriberCount: true, videoCount: '1', viewCount: '2' } }] } })
    expect((await linkYoutube('c', U, D({ f }))).info.subscribers).toBeUndefined()
  })
  it('refuses an unknown account id and a disconnected account', async () => {
    await expect(getYoutubeAccessToken(D(), 'nope')).rejects.toThrow(/not found/)
    const a = await linkYoutube('c', U, D({ f: fakeFetch(happy) }))
    await disconnectYoutube(D({ f: fakeFetch(() => ({ body: {} })) }), a.id)
    await expect(getYoutubeAccessToken(D(), a.id)).rejects.toBeInstanceOf(ReconnectNeeded)
  })
})

describe('disconnect', () => {
  it('revokes at Google and wipes our tokens, keeping the account row', async () => {
    const a = await linkYoutube('c', U, D({ f: fakeFetch(happy) }))
    const calls: string[] = []
    await disconnectYoutube(D({ f: fakeFetch(() => ({ body: {} }), calls) }), a.id)
    expect(calls.some((c) => c.includes('/revoke'))).toBe(true)
    expect(first()).toMatchObject({ status: 'disconnected', accessTokenEnc: null, refreshTokenEnc: null })
  })
  it('relinking a disconnected channel reuses the same account', async () => {
    const a = await linkYoutube('c', U, D({ f: fakeFetch(happy) }))
    await disconnectYoutube(D({ f: fakeFetch(() => ({ body: {} })) }), a.id)
    const b = await linkYoutube('c', U, D({ f: fakeFetch(happy) }))
    expect(b.id).toBe(a.id)
    expect(first().status).toBe('connected')
  })
})


import { fetchRecentUploadTitles } from './index'
describe('recent uploads', () => {
  const route: Handler = (u) => u.includes('/channels') ? { body: { items: [{ contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] } }
    : { body: { items: [{ snippet: { title: 'A' } }, { snippet: { title: 'Private video' } }, { snippet: { title: 'B' } }] } }
  it('returns titles, skipping private/deleted placeholders', async () => {
    expect(await fetchRecentUploadTitles('AT', 10, fakeFetch(route))).toEqual(['A', 'B'])
  })
  it('returns [] for a brand-new channel with no uploads playlist', async () => {
    expect(await fetchRecentUploadTitles('AT', 10, fakeFetch(() => ({ body: { items: [{ contentDetails: { relatedPlaylists: {} } }] } })))).toEqual([])
  })
  it('flags reconnect on 401', async () => {
    await expect(fetchRecentUploadTitles('AT', 10, fakeFetch(() => ({ status: 401, body: {} })))).rejects.toBeInstanceOf(ReconnectNeeded)
  })
})

import { fetchChannelVideos, parseDuration } from './index'
describe('channel videos', () => {
  it('parses ISO durations', () => {
    expect(parseDuration('PT45S')).toBe(45); expect(parseDuration('PT1M5S')).toBe(65)
    expect(parseDuration('PT1H2M3S')).toBe(3723); expect(parseDuration('garbage')).toBe(0)
  })
  const route: Handler = (u) => u.includes('/channels') ? { body: { items: [{ contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] } }
    : u.includes('/playlistItems') ? { body: { items: [{ contentDetails: { videoId: 'a' } }, { contentDetails: { videoId: 'b' } }] } }
      : { body: { items: [
        { id: 'a', snippet: { title: 'One', publishedAt: '2026-01-01T00:00:00Z', tags: ['x'] }, contentDetails: { duration: 'PT30S' }, statistics: { viewCount: '100', likeCount: '10' }, status: { privacyStatus: 'public' } },
        { id: 'b', snippet: { title: 'Two', publishedAt: '2026-01-02T00:00:00Z' }, contentDetails: { duration: 'PT5M' }, statistics: { viewCount: '5' }, status: { privacyStatus: 'private' } }] } }
  it('joins ids with stats and tolerates missing fields', async () => {
    const v = await fetchChannelVideos('AT', 50, fakeFetch(route))
    expect(v).toHaveLength(2)
    expect(v[0]).toMatchObject({ id: 'a', durationS: 30, views: 100, likes: 10, tags: ['x'] })
    expect(v[1]).toMatchObject({ comments: 0, likes: 0, privacy: 'private', tags: [] })
  })
  it('returns [] for a channel with no uploads', async () => {
    expect(await fetchChannelVideos('AT', 50, fakeFetch(() => ({ body: { items: [{ contentDetails: { relatedPlaylists: {} } }] } })))).toEqual([])
  })
})

describe('youtube upload', () => {
  const file = new Uint8Array([1, 2, 3])
  const publishAt = new Date(Date.now() + 3600_000)
  const calls: { url: string; init?: RequestInit }[] = []
  const mk = (handlers: ((url: string, init?: RequestInit) => Response)[]) => {
    calls.length = 0
    let i = 0
    return (async (url: string, init?: RequestInit) => { calls.push({ url, init }); return handlers[Math.min(i++, handlers.length - 1)]!(url, init) }) as unknown as typeof fetch
  }
  const input = { file, title: 'T', description: 'D', hashtags: ['#a', 'b'], publishAt, aiGenerated: true }

  it('starts a resumable upload as private with a publish time, then sends the bytes', async () => {
    const f = mk([() => new Response('{}', { status: 200, headers: { location: 'https://up/1' } }), () => new Response('{"id":"VID1"}', { status: 200 })])
    expect(await uploadYoutubeVideo('tok', input, f)).toBe('VID1')
    const meta = JSON.parse(String(calls[0]!.init!.body))
    expect(meta.status).toMatchObject({ privacyStatus: 'private', publishAt: publishAt.toISOString(), containsSyntheticMedia: true })
    expect(meta.snippet.description).toContain('#Shorts')
    expect(meta.snippet.tags).toEqual(['a', 'b'])
    expect(calls[1]!.url).toBe('https://up/1')
  })

  it('refuses a publish time that is not in the future, without calling YouTube', async () => {
    const f = mk([() => new Response('{}')])
    await expect(uploadYoutubeVideo('tok', { ...input, publishAt: new Date(Date.now() - 1000) }, f)).rejects.toThrow(/future/)
    expect(calls).toHaveLength(0)
  })

  it('retries without the AI field if YouTube rejects it', async () => {
    const f = mk([
      () => new Response('{"error":{"message":"Unknown name containsSyntheticMedia"}}', { status: 400 }),
      () => new Response('{}', { status: 200, headers: { location: 'https://up/2' } }),
      () => new Response('{"id":"VID2"}', { status: 200 }),
    ])
    expect(await uploadYoutubeVideo('tok', input, f)).toBe('VID2')
    expect(JSON.parse(String(calls[1]!.init!.body)).status.containsSyntheticMedia).toBeUndefined()
  })

  it('maps 401 to reconnect and quota errors to a clear message', async () => {
    await expect(uploadYoutubeVideo('tok', input, mk([() => new Response('{}', { status: 401 })]))).rejects.toBeInstanceOf(ReconnectNeeded)
    await expect(uploadYoutubeVideo('tok', input, mk([() => new Response('{"error":{"errors":[{"reason":"quotaExceeded"}]}}', { status: 403 })]))).rejects.toThrow(/limit reached/)
  })

  it('reports which videos still exist on YouTube', async () => {
    const f = mk([() => new Response('{"items":[{"id":"A","status":{"privacyStatus":"private","publishAt":"2030-01-01T00:00:00Z"}}]}')])
    const m = await fetchVideoStatuses('tok', ['A', 'B'], f)
    expect(m.get('A')?.privacyStatus).toBe('private')
    expect(m.has('B')).toBe(false)
  })
})
