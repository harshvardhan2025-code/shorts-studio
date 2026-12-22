export type Level = 'pass' | 'warn' | 'fail'
export interface Check { check: string; level: Level; detail: string }
export interface Script {
  title: string; language?: string; hook: string; cta: string; description: string; caption?: string; hashtags: string[]
  beats: { text: string; onScreen?: string; visual: { kind: string; query: string; prompt?: string } }[]
}
export interface Profile {
  name: string; niche: string; audience: string; tone: string; language: string; keywords: string[]; bannedTopics: string[]
  shortsPerRun: number; autofilledFields: string[]; schedule: { cadencePerWeek?: number }
}
export interface AccountView {
  id: string; platform: 'youtube' | 'instagram'; title: string; handle?: string | null; status: 'connected' | 'reconnect_needed' | 'disconnected'
  info: { thumbnail?: string; subscribers?: number; videos: number; views: number; description?: string }; linkedAt: string; profile: Profile
}

export interface PostView {
  id: string; status: 'queued' | 'uploading' | 'scheduled' | 'published' | 'failed' | 'deleted_on_platform'
  publishAt: string; platformVideoId: string | null; error: string | null; delayed: boolean
  /** Too late to move or cancel: it is uploading or already on YouTube. */
  locked: boolean
}

/** One short of a channel, as the screens show it. */
export interface LibItem {
  id: string; accountId: string; runId: string; runNumber: number | null; sample: boolean; title: string; topicTitle: string; hook: string
  description: string; hashtags: string[]; script: Script | null; durationS: number | null; aiGenerated: boolean; checks: Check[]; error: string | null
  createdAt: string; videoFile: string | null
  status: 'ready' | 'scheduled' | 'published' | 'attention' | 'remaking' | 'failed'
  label: string; tone: '' | 'ok' | 'warn' | 'bad'
  post: PostView | null
  /** The next free time for a ready short. */
  suggested: string | null
}

export interface RunLine { id: string; number: number; startedAt: string; shortCount: number; sample: boolean; label: string; tone: '' | 'ok' | 'warn' | 'bad' | 'sky' | 'plain' }

export interface TopicCard {
  id: string; title: string; angle: string; hook: string; picked: boolean; score: number; sources: string[]; tags: string[]
  stats: { views30: number; channels: number; fit: 'high' | 'medium' | 'low'; freshDays: number | null } | null
  fitReason: string | null
  evidence: { videoId: string; title: string; channel: string; views: number; ageDays: number }[]
}
export interface RunShort {
  topicTitle: string; shortId: string | null; title: string; state: string; script: Script | null; durationS: number | null; checks: Check[]; error: string | null; language: string
  /** For a short being remade: what it is doing now, in words. */
  step?: string | null
}
export interface RunView {
  id: string; accountId: string; /** A test run: no channel, watch and download only. */ test?: boolean; number: number; status: 'running' | 'done' | 'failed'; sample: boolean; basic: boolean; startedAt: string
  error: string | null; stopped: string | null; stoppedKind: 'no_topics' | 'credits' | null; planned: number; costUsd: number
  topics: TopicCard[]; shorts: RunShort[]; minutesLeft: number | null; otherRuns: { id: string; number: number }[]
}

export const fmt = (n?: number) => (n === undefined ? 'hidden' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n))
export const platformName = (p: string) => (p === 'youtube' ? 'YouTube' : 'Instagram')
export const profileReady = (p: { name: string; niche: string }) => !!p.name.trim() && !!p.niche.trim()
// Written out by hand: Node and the browser punctuate toLocaleString differently, which breaks hydration.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const day = (iso: string) => { const d = new Date(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}` }
/** "Dec 15, 6:00 PM", or "Today, 6:02 AM" and "Tomorrow, 6:02 AM" for the next two days, as in the design. */
export const when = (iso: string) => {
  const d = new Date(iso)
  const h = d.getHours() % 12 || 12
  const t = `${h}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((start(d) - start(new Date())) / 86_400_000)
  const lead = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : `${MONTHS[d.getMonth()]} ${d.getDate()}`
  return `${lead}, ${t}`
}
export const credits = (usd: number, digits = 2) => usd.toFixed(digits)
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
