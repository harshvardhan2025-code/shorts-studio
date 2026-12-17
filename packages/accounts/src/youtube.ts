export const YT_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
]

export interface YtConfig { clientId: string; clientSecret: string; redirectUri: string }
export interface Tokens { accessToken: string; refreshToken?: string; expiresAt: number; scopes: string[] }
export interface ChannelInfo {
  id: string; title: string; handle?: string; thumbnail?: string
  subscribers?: number; videos: number; views: number; description?: string; country?: string; createdAt?: string
}
type Fetch = typeof fetch

export class ReconnectNeeded extends Error {}

export function buildAuthUrl(cfg: YtConfig, state: string): string {
  const q = new URLSearchParams({
    client_id: cfg.clientId, redirect_uri: cfg.redirectUri, response_type: 'code', scope: YT_SCOPES.join(' '),
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`
}

async function tokenCall(cfg: YtConfig, body: Record<string, string>, f: Fetch) {
  const res = await f('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...body }),
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, any>
  return { ok: res.ok, json }
}

export async function exchangeCode(cfg: YtConfig, code: string, f: Fetch = fetch, now = Date.now()): Promise<Tokens> {
  const { ok, json } = await tokenCall(cfg, { code, grant_type: 'authorization_code', redirect_uri: cfg.redirectUri }, f)
  if (!ok || !json.access_token) throw new Error(`Google token exchange failed: ${json.error_description ?? json.error ?? 'unknown'}`)
  return {
    accessToken: json.access_token, refreshToken: json.refresh_token,
    expiresAt: now + (json.expires_in ?? 3600) * 1000, scopes: String(json.scope ?? '').split(' ').filter(Boolean),
  }
}

/** invalid_grant means the user revoked access or the 7-day Testing-mode token expired: flag reconnect. */
export async function refreshAccessToken(cfg: YtConfig, refreshToken: string, f: Fetch = fetch, now = Date.now()) {
  const { ok, json } = await tokenCall(cfg, { refresh_token: refreshToken, grant_type: 'refresh_token' }, f)
  if (json.error === 'invalid_grant') throw new ReconnectNeeded('Google refresh token no longer valid')
  if (!ok || !json.access_token) throw new Error(`Google token refresh failed: ${json.error_description ?? json.error ?? 'unknown'}`)
  return { accessToken: json.access_token as string, expiresAt: now + (json.expires_in ?? 3600) * 1000 }
}

export async function fetchChannel(accessToken: string, f: Fetch = fetch): Promise<ChannelInfo> {
  const res = await f('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true', {
    headers: { authorization: `Bearer ${accessToken}` },
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, any>
  if (res.status === 401) throw new ReconnectNeeded('YouTube rejected the access token')
  if (!res.ok) throw new Error(`YouTube channels.list failed: ${json.error?.message ?? res.status}`)
  const c = json.items?.[0]
  if (!c) throw new Error('This Google account has no YouTube channel. Create one at youtube.com, then reconnect.')
  const n = (v: unknown) => (v === undefined ? undefined : Number(v))
  return {
    id: c.id, title: c.snippet?.title ?? '', handle: c.snippet?.customUrl, description: c.snippet?.description, country: c.snippet?.country, createdAt: c.snippet?.publishedAt,
    thumbnail: c.snippet?.thumbnails?.default?.url,
    subscribers: c.statistics?.hiddenSubscriberCount ? undefined : n(c.statistics?.subscriberCount),
    videos: n(c.statistics?.videoCount) ?? 0, views: n(c.statistics?.viewCount) ?? 0,
  }
}

export async function revokeToken(token: string, f: Fetch = fetch): Promise<void> {
  await f('https://oauth2.googleapis.com/revoke', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }),
  }).catch(() => {})
}

/** Titles of the channel's most recent uploads (2 cheap API calls). Empty for a new channel. */
export async function fetchRecentUploadTitles(accessToken: string, max = 10, f: Fetch = fetch): Promise<string[]> {
  const auth = { authorization: `Bearer ${accessToken}` }
  const ch = await f('https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true', { headers: auth })
  if (ch.status === 401) throw new ReconnectNeeded('YouTube rejected the access token')
  const cj = (await ch.json().catch(() => ({}))) as Record<string, any>
  const uploads = cj.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
  if (!ch.ok || !uploads) return []
  const pl = await f(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=${max}&playlistId=${uploads}`, { headers: auth })
  const pj = (await pl.json().catch(() => ({}))) as Record<string, any>
  if (!pl.ok) return []
  return (pj.items ?? []).map((i: any) => String(i.snippet?.title ?? '')).filter((t: string) => t && t !== 'Private video' && t !== 'Deleted video')
}

export interface VideoStat {
  id: string; title: string; publishedAt: string; durationS: number
  views: number; likes: number; comments: number; tags: string[]; privacy: string
}

/** ISO 8601 duration (PT1H2M3S) to seconds. */
export function parseDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? '')
  if (!m) return 0
  return (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + +(m[4] ?? 0)
}

/** The channel's latest uploads with stats. ~1 unit per 50 videos for ids plus 1 per 50 for details. */
export async function fetchChannelVideos(accessToken: string, max = 50, f: Fetch = fetch): Promise<VideoStat[]> {
  const auth = { authorization: `Bearer ${accessToken}` }
  const ch = await f('https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true', { headers: auth })
  if (ch.status === 401) throw new ReconnectNeeded('YouTube rejected the access token')
  const cj = (await ch.json().catch(() => ({}))) as Record<string, any>
  const uploads = cj.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
  if (!ch.ok || !uploads) return []

  const ids: string[] = []
  let page = ''
  while (ids.length < max) {
    const r = await f(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${uploads}${page}`, { headers: auth })
    const j = (await r.json().catch(() => ({}))) as Record<string, any>
    if (!r.ok) break
    for (const i of j.items ?? []) if (i.contentDetails?.videoId) ids.push(i.contentDetails.videoId)
    if (!j.nextPageToken) break
    page = `&pageToken=${j.nextPageToken}`
  }
  const out: VideoStat[] = []
  for (let i = 0; i < Math.min(ids.length, max); i += 50) {
    const batch = ids.slice(i, Math.min(i + 50, max)).join(',')
    const r = await f(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics,status&id=${batch}`, { headers: auth })
    const j = (await r.json().catch(() => ({}))) as Record<string, any>
    if (!r.ok) break
    for (const v of j.items ?? []) {
      out.push({
        id: v.id, title: v.snippet?.title ?? '', publishedAt: v.snippet?.publishedAt ?? '', durationS: parseDuration(v.contentDetails?.duration),
        views: Number(v.statistics?.viewCount ?? 0), likes: Number(v.statistics?.likeCount ?? 0), comments: Number(v.statistics?.commentCount ?? 0),
        tags: v.snippet?.tags ?? [], privacy: v.status?.privacyStatus ?? 'public',
      })
    }
  }
  return out
}

export interface UploadInput {
  file: Uint8Array; title: string; description: string; hashtags: string[]
  /** When YouTube should make it public. Leave out to publish it at once. */
  publishAt?: Date
  /** Tells YouTube the video contains AI-made or altered content (the disclosure label). */
  aiGenerated: boolean
}

/**
 * Upload a video. With `publishAt` it goes up PRIVATE and YouTube publishes it at that time, even if this app is
 * offline; without it the video is public at once. Either way the owner can edit or delete it in YouTube Studio.
 * Costs about 1600 quota units (default quota is 10,000 a day).
 */
export async function uploadYoutubeVideo(accessToken: string, v: UploadInput, f: Fetch = fetch): Promise<string> {
  if (v.publishAt && v.publishAt.getTime() < Date.now() + 60_000) throw new Error('The publish time must be in the future.')
  const tags = v.hashtags.map((h) => h.replace(/^#/, '')).filter(Boolean)
  const tagLine = [...new Set([...v.hashtags.map((h) => (h.startsWith('#') ? h : '#' + h)), '#Shorts'])].join(' ')
  const meta = (withSynthetic: boolean) => ({
    snippet: { title: v.title.slice(0, 100), description: `${v.description}\n\n${tagLine}`.trim(), tags, categoryId: '15' },
    status: {
      ...(v.publishAt ? { privacyStatus: 'private', publishAt: v.publishAt.toISOString() } : { privacyStatus: 'public' }), selfDeclaredMadeForKids: false,
      ...(withSynthetic ? { containsSyntheticMedia: v.aiGenerated } : {}),
    },
  })
  const init = async (withSynthetic: boolean) => f('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${accessToken}`, 'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-type': 'video/mp4', 'x-upload-content-length': String(v.file.byteLength),
    },
    body: JSON.stringify(meta(withSynthetic)),
  })
  let res = await init(true)
  if (res.status === 400) {
    // Older API surfaces reject the disclosure field; the upload itself is still valid without it.
    const body = (await res.clone().json().catch(() => ({}))) as { error?: { message?: string } }
    if (/containsSyntheticMedia|unknown name/i.test(body.error?.message ?? '')) res = await init(false)
  }
  await assertOk(res, 'start upload')
  const url = res.headers.get('location')
  if (!url) throw new Error('YouTube did not return an upload address.')
  const put = await f(url, { method: 'PUT', headers: { 'content-type': 'video/mp4', 'content-length': String(v.file.byteLength) }, body: v.file as unknown as BodyInit })
  await assertOk(put, 'upload the video')
  const json = (await put.json()) as { id?: string }
  if (!json.id) throw new Error('YouTube accepted the upload but returned no video id.')
  return json.id
}

async function assertOk(res: Response, what: string): Promise<void> {
  if (res.ok) return
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; errors?: { reason?: string }[] } }
  if (res.status === 401) throw new ReconnectNeeded('YouTube rejected the access token')
  const reason = body.error?.errors?.[0]?.reason
  if (reason === 'quotaExceeded' || reason === 'uploadLimitExceeded') throw new Error(`YouTube limit reached (${reason}). Try again tomorrow.`)
  throw new Error(`YouTube could not ${what}: ${body.error?.message ?? res.status}`)
}

export interface RemoteVideo { id: string; privacyStatus: string; publishAt?: string }

/** Current state of videos on YouTube. A video missing from the result was deleted (or is not visible to this account). */
export async function fetchVideoStatuses(accessToken: string, ids: string[], f: Fetch = fetch): Promise<Map<string, RemoteVideo>> {
  const out = new Map<string, RemoteVideo>()
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50)
    const res = await f(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${batch.join(',')}`, { headers: { authorization: `Bearer ${accessToken}` } })
    await assertOk(res, 'read video status')
    const json = (await res.json()) as { items?: { id: string; status?: { privacyStatus?: string; publishAt?: string } }[] }
    for (const it of json.items ?? []) out.set(it.id, { id: it.id, privacyStatus: it.status?.privacyStatus ?? 'unknown', publishAt: it.status?.publishAt })
  }
  return out
}

/** Views and likes per video. Videos that are gone are left out. */
export async function fetchVideoViews(accessToken: string, ids: string[], f: Fetch = fetch): Promise<Map<string, { views: number; likes: number }>> {
  const out = new Map<string, { views: number; likes: number }>()
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50)
    const res = await f(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${batch.join(',')}`, { headers: { authorization: `Bearer ${accessToken}` } })
    await assertOk(res, 'read video views')
    const json = (await res.json()) as { items?: { id: string; statistics?: { viewCount?: string; likeCount?: string } }[] }
    for (const it of json.items ?? []) out.set(it.id, { views: Number(it.statistics?.viewCount ?? 0), likes: Number(it.statistics?.likeCount ?? 0) })
  }
  return out
}

// ── Sign in with Google (who the person is; no access to their channel) ────────

export function buildLoginUrl(cfg: YtConfig, state: string): string {
  const q = new URLSearchParams({ client_id: cfg.clientId, redirect_uri: cfg.redirectUri, response_type: 'code', scope: 'openid email profile', prompt: 'select_account', state })
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`
}

/** Exchanges a sign-in code and reads who it belongs to, straight from Google over TLS. */
export async function googleIdentity(cfg: YtConfig, code: string, f: Fetch = fetch): Promise<{ sub: string; email: string; name: string }> {
  const { accessToken } = await exchangeCode(cfg, code, f)
  const res = await f('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${accessToken}` } })
  const u = (await res.json().catch(() => ({}))) as { sub?: string; email?: string; email_verified?: boolean; name?: string }
  if (!res.ok || !u.sub || !u.email || u.email_verified === false) throw new Error('Google did not confirm your email address.')
  return { sub: u.sub, email: u.email, name: u.name ?? u.email }
}
