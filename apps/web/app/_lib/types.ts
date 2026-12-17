import type { ResearchReport } from '@shorts/core'

export type Level = 'pass' | 'warn' | 'fail'
export interface Topic { id: string; title: string; score: number; sources: string[] }
export interface Short {
  id: string; topic: Topic; state: string; attempts: number; durationS?: number; costUsd: number; aiGenerated: boolean; videoKey?: string
  usage?: { step: string; costUsd: number }[]
  checks: { check: string; level: Level; detail: string }[]; script?: { title: string; hook: string; cta: string; description: string; hashtags: string[]; beats: { text: string; onScreen?: string; visual: { kind: string; query: string } }[] }; error?: string
}
export interface Run {
  id: string; sample?: boolean; media?: 'basic' | 'sample'; status: 'running' | 'done' | 'failed'; stage: string; error?: string; startedAt: string
  profile?: { name: string; niche: string; audience: string; tone: string; language: string; bannedTopics: string[] }
  result: { enrich?: { keywords: string[]; competitors: string[]; pillars: string[] }; topics: Topic[]; selected: Topic[]; shorts: Short[]; discoverUsd: number; research?: ResearchReport; stopped?: string }
}
export interface Profile {
  name: string; niche: string; audience: string; tone: string; language: string; keywords: string[]; bannedTopics: string[]
  shortsPerRun: number; autofilledFields: string[]; schedule: { cadencePerWeek?: number }
}
export interface AccountView {
  id: string; platform: 'youtube' | 'instagram'; title: string; handle?: string | null; status: 'connected' | 'reconnect_needed' | 'disconnected'
  info: { thumbnail?: string; subscribers?: number; videos: number; views: number; description?: string }; linkedAt: string; profile: Profile
}

export const STAGES = ['Discover', 'Generate', 'Checks']
export const fmt = (n?: number) => (n === undefined ? 'hidden' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n))
export const stateTone = (s: string) => (s === 'ready' ? 'ok' : s === 'needs_attention' ? 'warn' : s === 'failed' ? 'bad' : '')
export const platformName = (p: string) => (p === 'youtube' ? 'YouTube' : 'Instagram')
export const profileReady = (p: { name: string; niche: string }) => !!p.name.trim() && !!p.niche.trim()

export interface Post {
  id: string; title: string; publishAt: string; status: 'uploading' | 'scheduled' | 'published' | 'failed' | 'deleted_on_platform'
  platformVideoId: string | null; error: string | null; videoFile: string
}

/** A saved short from the library API, with the post that currently holds it (if any). */
export interface LibShort {
  id: string; runId: string; sample: boolean; title: string; topicTitle: string; hook: string; description: string; hashtags: string[]
  state: string; aiGenerated: boolean; durationS: number | null; costUsd: number; error: string | null; videoFile: string | null; createdAt: string
  checks: { check: string; level: Level; detail: string }[]
  post: { id: string; status: Post['status']; publishAt: string; platformVideoId: string | null } | null
}
export interface Library {
  shorts: LibShort[]
  counts: { all: number; unscheduled: number; scheduled: number; published: number; attention: number }
  runs: { id: string; createdAt: string; count: number; sample: boolean }[]
}

/** One line of the run history. */
export interface RunSummary {
  id: string; status: 'running' | 'done' | 'failed'; stage: string; sample: boolean; startedAt: string; finishedAt: string | null; error: string | null
  topicCount: number; shortCount: number; readyCount: number; costUsd: number
}
