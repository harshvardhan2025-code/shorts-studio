import type { TopicKind } from './formats'

/** What Explore found and why. Shown on the Discover step and saved with the run. */
export interface Evidence { videoId: string; title: string; channel: string; views: number; subs: number | null; ageDays: number; /** Says it is AI-made (a guess from title, channel and description). */ ai?: boolean }

/**
 * A source found on the web: a Google News headline (dated, no text) or a web article (LangSearch: text, often undated).
 * Idea topics cite them; trend topics may cite headlines as what is in the news.
 */
export interface Article { id: string; title: string; site: string; url: string; /** ISO date, from the source or read from its text. Null when unknown: then it may be old. */ date: string | null; snippet: string
  /** 'news': a Google News headline. 'web': a web article. Missing in older runs (web). */
  from?: 'news' | 'web' }

/** A fact an idea topic is built on, and the ids of the sources it was checked against (each of its numbers appears in one). */
export interface Fact { text: string; sources: string[] }

export interface TopicInsight {
  title: string
  angle: string
  hook: string
  /** The format the script is written in. Older saved runs only have story, meme or music. */
  kind: TopicKind
  confidence: 'High' | 'Medium' | 'Low'
  channels: number
  fit: 'high' | 'medium' | 'low'
  fitReason: string
  /** A Google Trends term that matches, or null. */
  timely: string | null
  /** Half or more of the evidence videos say they are AI-made. */
  aiMade?: boolean
  evidence: Evidence[]
  /** 'idea': researched from the user's idea on the web because nothing trending matched it. Missing means from trending Shorts. */
  basis?: 'trend' | 'idea'
  /** The sources an idea topic cites. */
  articles?: Article[]
  /** An idea topic's facts, checked against its sources. The script may state only these. */
  facts?: Fact[]
  /** A trend topic's Google News headlines (what is in the news about it). */
  headlines?: Article[]
  /** The run had an idea and this trend topic is about it. */
  aboutIdea?: boolean
}

export interface ResearchReport {
  terms: string[]
  names: string[]
  videoCount: number
  topics: TopicInsight[]
  /** Structure learned from sample videos of the top topic, or null if it could not be studied. */
  pattern: string | null
  /** The format of the topic the pattern was studied from. Scripts in another format do not get it. Missing in older runs. */
  patternKind?: TopicKind
  samples: string[]
  /** Anything that was skipped or failed, in plain words. */
  notes: string[]
  /** Google News headlines read for the topic step. */
  headlines?: number
  /** Set when nothing trending matched the user's idea and the topics were researched from the web instead. */
  ideaResearch?: {
    /** 'none': YouTube found nothing; 'offIdea': trending topics were found but none was about the idea. */
    reason?: 'none' | 'offIdea'
    /** Searches the agent made, as "Google News: query" or "Web: query". */
    queries: string[]
    /** Sources found. */
    articles: number
    notice: string
    /** The newest dated event the agent found about the idea. */
    latest?: { what: string; date: string; source: string } | null
    /** Facts kept and dropped by the check against the sources. */
    checked?: { kept: number; dropped: number }
  }
}
