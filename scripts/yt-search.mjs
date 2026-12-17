// Try YouTube search for a topic. Usage: node scripts/yt-search.mjs "sheru sher ki kahani"
// Reads YOUTUBE_API_KEY from apps/web/.env.local and never prints it. Uses 1 of the 100 daily searches.
import { readFileSync } from 'node:fs'

const env = readFileSync(new URL('../apps/web/.env.local', import.meta.url), 'utf8')
const key = env.match(/^\s*YOUTUBE_API_KEY\s*=\s*(.*)$/m)?.[1].trim().replace(/^["']|["']$/g, '')
if (!key) {
  console.error('YOUTUBE_API_KEY is missing in apps/web/.env.local')
  process.exit(1)
}
if (!/^AIza[\w-]{35}$/.test(key)) console.warn(`Warning: the key does not look like a Google API key (length ${key.length}).`)

async function get(path, params) {
  const url = `https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`
  const res = await fetch(url, { headers: { 'x-goog-api-key': key } })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    console.error(`${path} failed (${res.status}): ${body.error?.message ?? 'no details'}`)
    process.exit(1)
  }
  return body
}

const q = process.argv[2] ?? 'sheru sher ki kahani'
const publishedAfter = new Date(Date.now() - 14 * 86_400_000).toISOString()
const found = await get('search', {
  part: 'snippet', type: 'video', q, publishedAfter, order: 'viewCount',
  videoDuration: 'short', regionCode: 'IN', relevanceLanguage: 'hi', maxResults: '50',
})
const ids = found.items.map((i) => i.id.videoId)
if (!ids.length) {
  console.log(`No videos for "${q}" in the last 14 days.`)
  process.exit(0)
}

const videos = await get('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') })
const seconds = (iso) => {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) ?? []
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)
}
const rows = videos.items
  .filter((v) => seconds(v.contentDetails.duration) <= 180)
  .map((v) => {
    const views = Number(v.statistics.viewCount ?? 0)
    const ageDays = Math.max((Date.now() - Date.parse(v.snippet.publishedAt)) / 86_400_000, 1)
    return {
      views, perDay: Math.round(views / ageDays), age: `${Math.floor(ageDays)}d`,
      channel: v.snippet.channelTitle.slice(0, 22), title: v.snippet.title.slice(0, 55),
      link: `https://youtu.be/${v.id}`,
    }
  })
  .sort((a, b) => b.views - a.views)

console.log(`"${q}": ${rows.length} Shorts from the last 14 days`)
console.table(rows.slice(0, 20))
