import { parseDuration } from '@shorts/accounts'
import type { Video, VideoSource } from './types'

export const LOOKBACK_DAYS = 14
export const MAX_SECONDS = 180
const CACHE_MS = 12 * 3600 * 1000

// Search results are cached so re-running does not spend the 100-searches-a-day quota.
const g = globalThis as unknown as { __ytSearch?: Map<string, { at: number; videos: Video[] }> }
const cache = (g.__ytSearch ??= new Map())

export function youtubeSource(o: { token?: () => Promise<string>; /** Public data only, no channel needed (test runs). */ apiKey?: string; language: 'en' | 'hi'; region?: string; fetch?: typeof fetch; now?: () => number }): VideoSource {
  const f = o.fetch ?? fetch
  const now = o.now ?? Date.now
  const region = o.region ?? 'IN'

  async function get(path: string, q: Record<string, string>): Promise<any> {
    const params = new URLSearchParams(q)
    if (o.apiKey) params.set('key', o.apiKey)
    const res = await f(`https://www.googleapis.com/youtube/v3/${path}?${params}`, o.apiKey ? undefined : { headers: { authorization: `Bearer ${await o.token!()}` } })
    const json: any = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`YouTube ${path} failed: ${json.error?.message ?? res.status}`)
    return json
  }

  return {
    async search(term) {
      const key = `${region}:${o.language}:${term.toLowerCase()}`
      const hit = cache.get(key)
      if (hit && now() - hit.at < CACHE_MS) return hit.videos

      const found = await get('search', {
        part: 'snippet', q: term, type: 'video', videoDuration: 'short', order: 'viewCount', maxResults: '50',
        publishedAfter: new Date(now() - LOOKBACK_DAYS * 864e5).toISOString(), regionCode: region, relevanceLanguage: o.language,
      })
      const ids: string[] = found.items?.map((i: any) => i.id.videoId) ?? []
      if (!ids.length) return []
      const details: any[] = (await get('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') })).items ?? []
      const channels = [...new Set(details.map((v) => v.snippet.channelId as string))]
      const subs = new Map<string, number | null>()
      for (const c of (await get('channels', { part: 'statistics', id: channels.join(',') })).items ?? []) {
        subs.set(c.id, c.statistics.hiddenSubscriberCount ? null : Number(c.statistics.subscriberCount))
      }
      const videos: Video[] = details.map((v) => ({
        id: v.id, title: v.snippet.title, channelId: v.snippet.channelId, channel: v.snippet.channelTitle,
        views: Number(v.statistics.viewCount ?? 0), subs: subs.get(v.snippet.channelId) ?? null,
        ageDays: +((now() - Date.parse(v.snippet.publishedAt)) / 864e5).toFixed(1), seconds: parseDuration(v.contentDetails.duration),
      })).filter((v) => v.seconds <= MAX_SECONDS)
      cache.set(key, { at: now(), videos })
      return videos
    },
  }
}
