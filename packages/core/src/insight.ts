/** What Explore found and why. Shown on the Discover step and saved with the run. */
export interface Evidence { videoId: string; title: string; channel: string; views: number; subs: number | null; ageDays: number }

export interface TopicInsight {
  title: string
  angle: string
  hook: string
  kind: 'story' | 'meme'
  confidence: 'High' | 'Medium' | 'Low'
  channels: number
  fit: 'high' | 'medium' | 'low'
  fitReason: string
  /** A Google Trends term that matches, or null. */
  timely: string | null
  evidence: Evidence[]
}

export interface ResearchReport {
  terms: string[]
  names: string[]
  videoCount: number
  topics: TopicInsight[]
  /** Story structure learned from sample videos, or null if it could not be studied. */
  pattern: string | null
  samples: string[]
  /** Anything that was skipped or failed, in plain words. */
  notes: string[]
}
