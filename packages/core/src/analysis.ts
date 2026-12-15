export interface VideoLike {
  id: string; title: string; publishedAt: string; durationS: number
  views: number; likes: number; comments: number; tags: string[]; privacy: string
}
export interface ChannelLike {
  title: string; handle?: string; description?: string; country?: string; createdAt?: string
  subscribers?: number; videos: number; views: number
}

export interface ChannelAnalysis {
  channel: ChannelLike
  /** Public videos analysed. */
  sample: number
  /** Patterns (best day, titles) are only reported from this many public videos up. */
  enoughForPatterns: boolean
  avgViews?: number
  medianViews?: number
  /** (likes + comments) / views over the sample. */
  engagementRate?: number
  shorts: number
  longForm: number
  /** Uploads per week over the last 90 days. */
  uploadsPerWeek?: number
  firstUpload?: string
  lastUpload?: string
  topVideos: { id: string; title: string; views: number; vsMedian?: number }[]
  byWeekday?: { day: string; count: number; avgViews: number }[]
  bestWeekday?: string
  byHour?: { hour: number; count: number; avgViews: number }[]
  bestHour?: number
  titles?: { avgLength: number; pctWithNumber: number; pctQuestion: number; pctWithEmojiOrHashtag: number }
  topTags: { term: string; count: number }[]
  topKeywords: { term: string; count: number }[]
  recommendations: string[]
  tz: string
}

export const MIN_FOR_PATTERNS = 6
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const IST_MIN = 330
const STOP = new Set(('a an the and or of to in on for with is are was be this that it its at by from as how why what your you i my we our ' +
  'so not no do does did can will just more most very best top new vs ft feat official video shorts short but make makes get got into out up all any').split(' '))

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined)
function median(xs: number[]) {
  if (!xs.length) return undefined
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}
const count = (terms: string[], n: number, min = 2) => {
  const m = new Map<string, number>()
  for (const t of terms) m.set(t, (m.get(t) ?? 0) + 1)
  return [...m].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([term, c]) => ({ term, count: c }))
}

/** Pure channel analysis. `now` is injectable for tests. Times are reported in IST (the SOW is India-first). */
export function analyzeChannel(channel: ChannelLike, all: VideoLike[], now = Date.now()): ChannelAnalysis {
  const vids = all.filter((v) => v.privacy === 'public')
  const views = vids.map((v) => v.views)
  const med = median(views)
  const enough = vids.length >= MIN_FOR_PATTERNS
  const totalViews = views.reduce((a, b) => a + b, 0)
  const interactions = vids.reduce((a, v) => a + v.likes + v.comments, 0)

  const dates = vids.map((v) => Date.parse(v.publishedAt)).filter((t) => !Number.isNaN(t)).sort((a, b) => a - b)
  const recent = dates.filter((t) => now - t <= 90 * 86400000 && t <= now).length

  const a: ChannelAnalysis = {
    channel, sample: vids.length, enoughForPatterns: enough, tz: 'IST, UTC+5:30',
    avgViews: vids.length ? Math.round(totalViews / vids.length) : undefined,
    medianViews: med === undefined ? undefined : Math.round(med),
    engagementRate: totalViews > 0 ? interactions / totalViews : undefined,
    shorts: vids.filter((v) => v.durationS > 0 && v.durationS <= 60).length,
    longForm: vids.filter((v) => v.durationS > 60).length,
    uploadsPerWeek: vids.length ? recent / (90 / 7) : undefined,
    firstUpload: dates.length ? new Date(dates[0]!).toISOString() : undefined,
    lastUpload: dates.length ? new Date(dates[dates.length - 1]!).toISOString() : undefined,
    topVideos: [...vids].sort((x, y) => y.views - x.views).slice(0, 5)
      .map((v) => ({ id: v.id, title: v.title, views: v.views, vsMedian: med && med > 0 ? +(v.views / med).toFixed(1) : undefined })),
    topTags: enough ? count(vids.flatMap((v) => v.tags.map((t) => t.toLowerCase())), 10) : [],
    topKeywords: enough
      ? count(vids.flatMap((v) => (v.title.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !/^d+$/.test(w) && !STOP.has(w))), 10)
      : [],
    recommendations: [],
  }

  if (enough) {
    const shift = (t: number) => new Date(t + IST_MIN * 60000)
    const day = DAYS.map((d) => ({ d, v: [] as number[] }))
    const hour = Array.from({ length: 24 }, () => [] as number[])
    for (const v of vids) {
      const t = Date.parse(v.publishedAt); if (Number.isNaN(t)) continue
      const s = shift(t)
      day[s.getUTCDay()]!.v.push(v.views); hour[s.getUTCHours()]!.push(v.views)
    }
    a.byWeekday = day.map((x) => ({ day: x.d, count: x.v.length, avgViews: Math.round(avg(x.v) ?? 0) }))
    a.byHour = hour.map((x, h) => ({ hour: h, count: x.length, avgViews: Math.round(avg(x) ?? 0) }))
    // A best slot needs at least 2 videos behind it, otherwise one lucky post wins.
    const best = <T extends { count: number; avgViews: number }>(xs: T[]) => xs.filter((x) => x.count >= 2).sort((p, q) => q.avgViews - p.avgViews)[0]
    a.bestWeekday = best(a.byWeekday)?.day
    a.bestHour = best(a.byHour)?.hour

    const n = vids.length
    const pct = (f: (t: string) => boolean) => Math.round((vids.filter((v) => f(v.title)).length / n) * 100)
    a.titles = {
      avgLength: Math.round(vids.reduce((s, v) => s + [...v.title].length, 0) / n),
      pctWithNumber: pct((t) => /\d/.test(t)),
      pctQuestion: pct((t) => /\?|？/.test(t)),
      pctWithEmojiOrHashtag: pct((t) => /\p{Extended_Pictographic}|#/u.test(t)),
    }
  }

  a.recommendations = recommend(a)
  return a
}

function recommend(a: ChannelAnalysis): string[] {
  const r: string[] = []
  if (a.sample === 0) {
    r.push('No videos yet. Publish your first few Shorts so the app has something to learn from; even 6 videos unlock posting-time and title insights.')
    r.push('Add a channel description and keywords on YouTube so niche, audience and tone can be filled in automatically.')
    return r
  }
  if (!a.enoughForPatterns) r.push(`Only ${a.sample} public video${a.sample === 1 ? '' : 's'} so far. Patterns such as best day and title style appear from ${MIN_FOR_PATTERNS} videos.`)
  if (a.uploadsPerWeek !== undefined && a.uploadsPerWeek < 1) r.push(`You post about ${a.uploadsPerWeek.toFixed(1)} videos a week. Channels grow faster with 3 to 5 Shorts a week; the app can produce that volume.`)
  if (a.bestWeekday && a.bestHour !== undefined) r.push(`Your best-performing slot so far is ${a.bestWeekday} around ${String(a.bestHour).padStart(2, '0')}:00 IST. Try scheduling there.`)
  if (a.shorts === 0 && a.longForm > 0) r.push('All your videos are long-form. Shorts reach new viewers differently, so test a few.')
  if (a.engagementRate !== undefined && a.engagementRate < 0.02) r.push('Engagement is under 2% of views. End each short with a clear question or call to action.')
  if (a.titles && a.titles.pctWithNumber < 20) r.push('Few titles use numbers. Titles like "5 cheap dinners" often make the content more concrete.')
  if (a.topVideos[0] && a.topVideos[0].vsMedian && a.topVideos[0].vsMedian >= 3) r.push(`"${a.topVideos[0].title}" got ${a.topVideos[0].vsMedian}x your median views. Make more shorts on that topic.`)
  return r
}
