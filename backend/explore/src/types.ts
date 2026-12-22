import type { ResearchReport, TopicInsight } from '@shorts/core'

export interface ExploreProfile {
  niche: string; audience: string; tone: string; language: 'en' | 'hi'; keywords: string[]; bannedTopics: string[]
  /** No niche chosen: start from what is most popular right now, not from search terms. */
  open?: boolean
}
export interface Video {
  id: string; title: string; channelId: string; channel: string; views: number; subs: number | null; ageDays: number; seconds: number
  /** The title, channel or description says it is AI-made (a guess, see ai.ts). */
  ai?: boolean
}
export interface Trend { term: string; headline: string }
export interface VideoSource {
  search(term: string): Promise<Video[]>
  /** The most viewed Shorts of the last `days` days in the region, on any topic. Optional: a source without it can't do the no-niche mode. */
  popular?(days: number): Promise<Video[]>
}

export interface NameHit { name: string; videoIds: string[] }
export interface GroupedTopic {
  title: string; angle: string; hook: string; fit: 'high' | 'medium' | 'low'; fitReason: string
  kind: 'story' | 'meme' | 'music'; timely: string | null; videoIds: string[]
}
/** Everything that needs a language model. Gemini today; swap the implementation to change model. */
export interface Brain {
  /** `popularNow`: titles already found in no-niche mode, so the terms cover other kinds of content. */
  terms(profile: ExploreProfile, popularNow?: string[]): Promise<string[]>
  names(videos: { id: string; title: string }[]): Promise<NameHit[]>
  group(input: { profile: ExploreProfile; videos: { id: string; title: string; channel: string; ai?: boolean }[]; trends: Trend[]; done: string[] }): Promise<GroupedTopic[]>
  /** Story structure from sample videos (public YouTube URLs). */
  pattern(urls: string[]): Promise<string>
}

export interface ExploreResult { topics: TopicInsight[]; report: ResearchReport }
