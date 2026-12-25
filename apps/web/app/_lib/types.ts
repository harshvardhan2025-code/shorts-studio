export type Level = 'pass' | 'warn' | 'fail'
export interface Check { check: string; level: Level; detail: string }
export interface Script {
  title: string; language?: string; hook: string; cta: string; description: string; caption?: string; hashtags: string[]
  beats: { text: string; onScreen?: string; visual: { kind: string; query: string; prompt?: string } }[]
  /** Seconds each scene plays, in order (scene 1 is the hook and beat 1). Missing on scripts made before 23 Dec 2026. */
  sceneSeconds?: number[]
  /** Set when the pipeline lengthened the chosen length because the topic did not fit as full sentences. */
  targetS?: number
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
  /** 'idea': researched from the user's idea on the web because nothing trending matched it. */
  basis?: 'trend' | 'idea'
  /** The web articles an idea topic cites. */
  articles?: { id: string; title: string; site: string; url: string; date: string | null; from: 'news' | 'web' }[]
  /** An idea topic's facts, each checked against the sources it names (ids into `articles`). */
  facts?: { text: string; sources: string[] }[]
  /** A trend topic's Google News headlines. */
  headlines?: { title: string; site: string; url: string; date: string | null }[]
}
export interface RunShort {
  topicTitle: string; shortId: string | null; title: string; state: string; script: Script | null; durationS: number | null; checks: Check[]; error: string | null; language: string
  /** For a short being remade: what it is doing now, in words. */
  step?: string | null
  /** Live runs: seconds left in the step it is at, and in the whole short. */
  eta?: { step: number; total: number } | null
  /** When each of its steps started (script, voice, visuals, render, check), for the generation screen. */
  marks?: { step: string; at: string }[]
  /** A Pro short (a video clip per scene). */
  pro?: boolean
}
export interface RunView {
  id: string; accountId: string; /** A test run: no channel, watch and download only. */ test?: boolean; number: number; status: 'running' | 'done' | 'failed'; sample: boolean; basic: boolean; startedAt: string
  error: string | null; stopped: string | null; stoppedKind: 'no_topics' | 'credits' | 'user' | null; planned: number; costUsd: number
  topics: TopicCard[]; shorts: RunShort[]; minutesLeft: number | null; otherRuns: { id: string; number: number }[]
  /** Set when nothing trending matched the user's idea and the topics were researched on the web: said on the Discover step. */
  notice?: string | null
  /** Set when the idea was researched (nothing trending matched it): why, the newest dated event found, and the fact check. */
  research?: { reason: 'none' | 'offIdea'; latest: { what: string; date: string; source: string } | null; checked: { kept: number; dropped: number } | null; sources: number } | null
  /** What the discovery screen shows: live runs, and finished runs saved with their steps. */
  discovery?: DiscoveryView
  /** What the user set when starting the run: the Input step. */
  inputs: RunInputs
}

/** The Input step: what the user chose for this run, read-only. */
export interface RunInputs {
  /** False for runs saved before inputs were kept: only what the profile held (niche, language, tone, audience) is known. */
  complete: boolean
  niche: string; language: string; tone: string; audience: string
  idea: string | null; n: number | null; pro: number | null; mode: 'auto' | 'ask' | null; premiumVoice: boolean | null
  /** Seconds asked for; 0 = automatic; null = not recorded. */
  lengthS: number | null
  /** Fields that differ from the standard setting, to mark them. */
  changed: string[]
  /** What "Run again with these inputs" fills in. */
  preset: { n?: number; pro?: number; niche?: string; language?: 'en' | 'hi'; idea?: string; premiumVoice?: boolean; lengthS?: number }
}

/** A run's discovery, as the two-panel screen shows it. */
export interface DiscoveryView {
  mode: 'auto' | 'ask'
  /** Waiting for the user to change the topics or move on. */
  awaiting: boolean
  /** The pipeline log keys so far, with when each started (ISO). */
  steps: { key: string; at: string; detail?: string }[]
  /** Seconds left in each step, in order (finished steps are 0), and in all of discovery. Live runs only. */
  eta?: { left: Record<string, number>; total: number }
  /** What the user typed (up to 5 lines), and the run's other choices, for the brief strip. */
  brief: { niche: string; language: string; idea: string; n: number; pro: number }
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
