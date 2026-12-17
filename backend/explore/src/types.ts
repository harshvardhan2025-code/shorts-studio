import type { ResearchReport, TopicInsight } from '@shorts/core'

export interface ExploreProfile {
  niche: string; audience: string; tone: string; language: 'en' | 'hi'; keywords: string[]; bannedTopics: string[]
}
export interface Video {
  id: string; title: string; channelId: string; channel: string; views: number; subs: number | null; ageDays: number; seconds: number
}
export interface Trend { term: string; headline: string }
export interface VideoSource { search(term: string): Promise<Video[]> }

export interface NameHit { name: string; videoIds: string[] }
export interface GroupedTopic {
  title: string; angle: string; hook: string; fit: 'high' | 'medium' | 'low'; fitReason: string
  kind: 'story' | 'meme'; timely: string | null; videoIds: string[]
}
/** Everything that needs a language model. Gemini today; swap the implementation to change model. */
export interface Brain {
  terms(profile: ExploreProfile): Promise<string[]>
  names(videos: { id: string; title: string }[]): Promise<NameHit[]>
  group(input: { profile: ExploreProfile; videos: { id: string; title: string; channel: string }[]; trends: Trend[]; done: string[] }): Promise<GroupedTopic[]>
  /** Story structure from sample videos (public YouTube URLs). */
  pattern(urls: string[]): Promise<string>
}

export interface ExploreResult { topics: TopicInsight[]; report: ResearchReport }
