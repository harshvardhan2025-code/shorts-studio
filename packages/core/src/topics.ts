import type { TopicKind } from './formats'

export interface Topic {
  id: string
  title: string
  angle: string
  hook: string
  score: number
  sources: string[]
  fingerprint: string
  /** Format of the short (news, explainer, story...). Missing on older topics: written as a story, as before. */
  kind?: TopicKind
}

export interface ScoreParts { momentum: number; fit: number; saturation: number; freshness: number }

/** All parts 0..1. Saturation is a penalty. Weights are starting values (SOW R-14). */
export function scoreTopic(p: ScoreParts): number {
  return +(0.4 * p.momentum + 0.3 * p.fit + 0.2 * (1 - p.saturation) + 0.1 * p.freshness).toFixed(4)
}

/** Order- and punctuation-insensitive, Unicode-safe (Hindi keeps its letters). */
export function fingerprint(title: string): string {
  const words = title.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  return [...new Set(words)].sort().join('-')
}

export function selectTopics(
  topics: Topic[],
  opts: { n: number; banned: string[]; recent: string[] },
): Topic[] {
  const banned = opts.banned.map((b) => b.toLowerCase()).filter(Boolean)
  const seen = new Set(opts.recent)
  const out: Topic[] = []
  for (const t of [...topics].sort((a, b) => b.score - a.score)) {
    const text = `${t.title} ${t.angle}`.toLowerCase()
    if (banned.some((b) => text.includes(b))) continue
    if (seen.has(t.fingerprint)) continue
    seen.add(t.fingerprint)
    out.push(t)
    if (out.length >= opts.n) break
  }
  return out
}
