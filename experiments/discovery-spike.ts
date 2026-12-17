// Throwaway test of the YouTube half of discovery. Read-only. Not part of the app.
// Run: npx tsx --env-file=apps/web/.env.local experiments/discovery-spike.ts "term 1" "term 2"
import { writeFileSync } from 'node:fs'
import { getYoutubeAccessToken } from '../packages/accounts/src'
import { dbStore, deps, youtubeConfig } from '../apps/web/lib/accounts'
import { parseDuration } from '../packages/accounts/src/youtube'

const ACCOUNT = process.env.SPIKE_ACCOUNT ?? 'fffb7ee9-4616-48b9-b715-9b298f31c95e'
const terms = process.argv.slice(2)

async function main() {
  const cfg = youtubeConfig()
  if (!cfg || !terms.length) throw new Error('Need Google client settings and at least one search term')
  const token = await getYoutubeAccessToken(deps(cfg), ACCOUNT)
  const own = (await dbStore.get(ACCOUNT))!.externalId

  const get = async (path: string, q: Record<string, string>) => {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(q)}`, { headers: { authorization: `Bearer ${token}` } })
    const json: any = await res.json()
    if (!res.ok) throw new Error(`${path}: ${json.error?.message ?? res.status}`)
    return json
  }
  const chunks = <T>(a: T[]) => Array.from({ length: Math.ceil(a.length / 50) }, (_, i) => a.slice(i * 50, i * 50 + 50))

  const found = new Map<string, string[]>() // video id -> terms that found it
  const publishedAfter = new Date(Date.now() - 14 * 864e5).toISOString()
  for (const q of terms) {
    const r = await get('search', { part: 'snippet', q, type: 'video', videoDuration: 'short', order: 'viewCount', publishedAfter, regionCode: 'IN', relevanceLanguage: 'hi', maxResults: '50' })
    console.log(`search "${q}": ${r.items.length} results`)
    for (const it of r.items) found.set(it.id.videoId, [...(found.get(it.id.videoId) ?? []), q])
  }

  const videos: any[] = []
  for (const ids of chunks([...found.keys()])) videos.push(...(await get('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') })).items)
  const kept = videos.filter((v) => parseDuration(v.contentDetails.duration) <= 180 && v.snippet.channelId !== own)

  const subs = new Map<string, number | null>()
  for (const ids of chunks([...new Set(kept.map((v) => v.snippet.channelId as string))])) {
    for (const c of (await get('channels', { part: 'statistics', id: ids.join(',') })).items) {
      subs.set(c.id, c.statistics.hiddenSubscriberCount ? null : Number(c.statistics.subscriberCount))
    }
  }

  const rows = kept.map((v) => {
    const views = Number(v.statistics.viewCount ?? 0), s = subs.get(v.snippet.channelId) ?? null
    return {
      id: v.id, url: `https://youtube.com/shorts/${v.id}`, title: v.snippet.title as string, channel: v.snippet.channelTitle as string, views, subs: s,
      ratio: s ? +(views / s).toFixed(2) : null, days: +((Date.now() - Date.parse(v.snippet.publishedAt)) / 864e5).toFixed(1),
      seconds: parseDuration(v.contentDetails.duration), lang: v.snippet.defaultAudioLanguage ?? null, category: v.snippet.categoryId, terms: found.get(v.id)!,
    }
  }).sort((a, b) => b.views - a.views)

  writeFileSync('experiments/spike-result.json', JSON.stringify(rows, null, 2))
  console.log(`\n${found.size} found, ${rows.length} kept, ${subs.size} channels\n`)
  console.log('TOP 40 BY VIEWS')
  for (const r of rows.slice(0, 40)) console.log([r.views, r.subs, r.days, r.seconds, r.category, r.channel, r.title.slice(0, 80), r.id].join(' | '))
}

main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1) })
