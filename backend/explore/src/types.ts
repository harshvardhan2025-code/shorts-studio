import type { Article, Fact, ResearchReport, TopicInsight, TopicKind } from '@shorts/core'

export interface ExploreProfile {
  niche: string; audience: string; tone: string; language: 'en' | 'hi'; keywords: string[]; bannedTopics: string[]
  /** No niche chosen: start from what is most popular right now, not from search terms. */
  open?: boolean
  /** What the user asked to look for (up to 5 lines). Sent with the profile to the search-term and topic prompts. */
  idea?: string
  /** Formats topics may take. Filled from the niche by `formatsFor` when not set. */
  formats?: TopicKind[]
}
export interface Video {
  id: string; title: string; channelId: string; channel: string; views: number; subs: number | null; ageDays: number; seconds: number
  /** The title, channel or description says it is AI-made (a guess, see ai.ts). */
  ai?: boolean
}
export interface Trend { term: string; headline: string }
export interface VideoSource {
  /** Recent Shorts for a term, most viewed first. `days`: how far back to look (default 14). */
  search(term: string, days?: number): Promise<Video[]>
  /** The most viewed Shorts of the last `days` days in the region, on any topic. Optional: a source without it can't do the no-niche mode. */
  popular?(days: number): Promise<Video[]>
}

export interface NameHit { name: string; videoIds: string[] }
export interface GroupedTopic {
  title: string; angle: string; hook: string; fit: 'high' | 'medium' | 'low'; fitReason: string
  kind: TopicKind; timely: string | null; videoIds: string[]
  /** Ids of the Google News headlines the topic is about. */
  newsIds?: string[]
  /** The run has an idea and this topic is about it. */
  aboutIdea?: boolean
}
/** Web search (LangSearch): article text, often without a date. Used by the research agent. */
export interface WebSource {
  search(query: string, freshness: 'oneWeek' | 'oneMonth'): Promise<Omit<Article, 'id'>[]>
}
/** Google News: dated headlines (no article text), newest first. */
export interface NewsSource {
  search(query: string, days: number): Promise<Omit<Article, 'id'>[]>
}

/** A topic the research agent wrote: like a grouped topic, but built on facts that cite source ids. */
export interface ResearchedTopic {
  title: string; angle: string; hook: string; fit: 'high' | 'medium' | 'low'; fitReason: string; kind: TopicKind
  facts: { text: string; sourceIds: string[] }[]
}
/** What the research agent found: its topics (not yet checked), every source it saw (ids S1...), and the searches it made. */
export interface ResearchOutput {
  topics: ResearchedTopic[]
  sources: Article[]
  queries: string[]
  latest: { what: string; date: string; sourceId: string } | null
}
/** Researches the user's idea when nothing trending matched it (research.ts: a LangGraph agent with search tools). */
export interface Researcher {
  research(input: { profile: ExploreProfile; done: string[]; reason: 'none' | 'offIdea'; log: (m: string) => void }): Promise<ResearchOutput>
}
export type { Fact }

/** Everything that needs a language model. Gemini today; swap the implementation to change model. */
export interface Brain {
  /** `popularNow`: titles already found in no-niche mode, so the terms cover other kinds of content. */
  terms(profile: ExploreProfile, popularNow?: string[]): Promise<string[]>
  /** `niche` is given in a niche run, so names of characters outside it (a meme in a tech niche) are not searched. */
  names(videos: { id: string; title: string }[], niche?: string): Promise<NameHit[]>
  group(input: { profile: ExploreProfile; videos: { id: string; title: string; channel: string; ai?: boolean }[]; trends: Trend[]; done: string[]
    /** Google News headlines of the last 14 days (id N1..., title, site, date). */
    headlines?: { id: string; title: string; site: string; date: string | null }[] }): Promise<GroupedTopic[]>
  /** Story structure from sample videos (public YouTube URLs). */
  pattern(urls: string[]): Promise<string>
}

export interface ExploreResult { topics: TopicInsight[]; report: ResearchReport }
