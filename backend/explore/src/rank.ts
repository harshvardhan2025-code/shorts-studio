import type { TopicInsight } from '@shorts/core'
import type { GroupedTopic, Trend, Video } from './types'

/** Channels smaller than this would give huge views-per-subscriber ratios from very few views. */
export const MIN_SUBS_FOR_RATIO = 1000

export const confidenceOf = (channels: number): TopicInsight['confidence'] => (channels >= 3 ? 'High' : channels >= 2 ? 'Medium' : 'Low')

const norm = (s: string) => s.trim().toLowerCase()
const RANK = { High: 3, Medium: 2, Low: 1 }
const ratio = (t: TopicInsight) => Math.max(0, ...t.evidence.map((e) => (e.subs ? e.views / Math.max(e.subs, MIN_SUBS_FOR_RATIO) : 0)))
const perDay = (t: TopicInsight) => Math.max(0, ...t.evidence.map((e) => e.views / Math.max(e.ageDays, 1)))

const wordsOf = (s: string) => new Set(norm(s).match(/[\p{L}\p{M}\p{N}]+/gu)?.filter((w) => w.length > 1) ?? [])

/**
 * True when a topic title is mostly made of words from one source video title, so it is that video re-worded, not a new
 * idea. Needs 2 or more words in the topic title: a one-word title cannot be told from a shared subject.
 */
export function copiesATitle(title: string, sources: string[]): boolean {
  const mine = wordsOf(title)
  if (mine.size < 2) return false
  return sources.some((s) => {
    const theirs = wordsOf(s)
    return [...mine].filter((w) => theirs.has(w)).length / mine.size >= 0.6
  })
}

/** Attach the real numbers to the model's groups, filter, and order. The model never supplies a number. */
export function rankTopics(groups: GroupedTopic[], videos: Video[], o: { banned: string[]; trends: Trend[]; done: string[]; /** Alternate topics backed mostly by AI-made videos with the rest, AI first, so any number picked is about half and half (no-niche mode). */ mixAi?: boolean }): TopicInsight[] {
  const byId = new Map(videos.map((v) => [v.id, v]))
  const banned = o.banned.map(norm).filter(Boolean)
  const done = new Set(o.done.map(norm))
  const terms = new Set(o.trends.map((t) => t.term))
  const out: TopicInsight[] = []
  for (const g of groups) {
    const evidence = [...new Set(g.videoIds)].flatMap((id) => {
      const v = byId.get(id)
      return v ? [{ videoId: v.id, title: v.title, channel: v.channel, views: v.views, subs: v.subs, ageDays: v.ageDays, ...(v.ai ? { ai: true } : {}) }] : []
    }).sort((a, b) => b.views - a.views)
    const text = norm(`${g.title} ${g.angle} ${g.hook}`)
    if (!evidence.length || banned.some((b) => text.includes(b)) || done.has(norm(g.title)) || copiesATitle(g.title, evidence.map((e) => e.title))) continue
    const channels = new Set(evidence.map((e) => byId.get(e.videoId)!.channelId)).size
    out.push({
      title: g.title, angle: g.angle, hook: g.hook, kind: g.kind, fit: g.fit, fitReason: g.fitReason,
      timely: g.timely && terms.has(g.timely) ? g.timely : null, channels, confidence: confidenceOf(channels), evidence, aiMade: evidence.length > 0 && evidence.filter((e) => e.ai).length * 2 >= evidence.length,
    })
  }
  // A poor fit is only worth showing when nothing fits better.
  const fitting = out.filter((t) => t.fit !== 'low')
  const sorted = (fitting.length ? fitting : out).sort((a, b) => RANK[b.confidence] - RANK[a.confidence] || Number(!!b.timely) - Number(!!a.timely) || ratio(b) - ratio(a) || perDay(b) - perDay(a))
  if (!o.mixAi) return sorted
  // The pipeline takes topics in this order, so alternating keeps the first 2, 3, 4... close to half AI-made, half real.
  const ai = sorted.filter((t) => t.aiMade), real = sorted.filter((t) => !t.aiMade)
  const mixed: TopicInsight[] = []
  for (let k = 0; k < Math.max(ai.length, real.length); k++) mixed.push(...[ai[k], real[k]].filter((t): t is TopicInsight => !!t))
  return mixed
}
