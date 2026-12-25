import type { Article, TopicInsight, TopicKind } from '@shorts/core'
import type { GroupedTopic, Trend, Video } from './types'

/** Channels smaller than this would give huge views-per-subscriber ratios from very few views. */
export const MIN_SUBS_FOR_RATIO = 1000

export const confidenceOf = (channels: number): TopicInsight['confidence'] => (channels >= 3 ? 'High' : channels >= 2 ? 'Medium' : 'Low')

const norm = (s: string) => s.trim().toLowerCase()
const RANK = { High: 3, Medium: 2, Low: 1 }
const FIT = { high: 2, medium: 1, low: 0 }
const ratio = (t: TopicInsight) => Math.max(0, ...t.evidence.map((e) => (e.subs ? e.views / Math.max(e.subs, MIN_SUBS_FOR_RATIO) : 0)))
const perDay = (t: TopicInsight) => Math.max(0, ...t.evidence.map((e) => e.views / Math.max(e.ageDays, 1)))

const wordsOf = (s: string) => new Set(norm(s).match(/[\p{L}\p{M}\p{N}]+/gu)?.filter((w) => w.length > 1) ?? [])

/**
 * True when a topic title is mostly made of words from one source video title, so it is that video re-worded, not a new
 * idea. Words that appear in two or more of the source titles are the shared subject (a product or event name such as
 * "iphone" or "fold"), not copying, so they are left out of the count. Needs 2 or more other words in the topic title:
 * a title of only subject words cannot be told from a shared subject.
 */
export function copiesATitle(title: string, sources: string[]): boolean {
  const sets = sources.map(wordsOf)
  const shared = new Set([...new Set(sets.flatMap((x) => [...x]))].filter((w) => sets.filter((x) => x.has(w)).length >= 2))
  const mine = [...wordsOf(title)].filter((w) => !shared.has(w))
  if (mine.length < 2) return false
  return sets.some((theirs) => mine.filter((w) => theirs.has(w)).length / mine.length >= 0.6)
}

/** Attach the real numbers to the model's groups, filter, and order. The model never supplies a number. */
export function rankTopics(groups: GroupedTopic[], videos: Video[], o: { banned: string[]; trends: Trend[]; done: string[]; /** Google News headlines the model saw (ids N1...): a topic keeps the ones it cites. */ headlines?: Article[]; /** Formats the run allows; a topic in another format is dropped, unless that would leave none. */ formats?: TopicKind[]; /** Alternate topics backed mostly by AI-made videos with the rest, AI first, so any number picked is about half and half (no-niche mode). */ mixAi?: boolean }): TopicInsight[] {
  const byId = new Map(videos.map((v) => [v.id, v]))
  const banned = o.banned.map(norm).filter(Boolean)
  const done = new Set(o.done.map(norm))
  const terms = new Set(o.trends.map((t) => t.term))
  const news = new Map((o.headlines ?? []).map((h) => [h.id, h]))
  const cited = (g: GroupedTopic) => [...new Set(g.newsIds ?? [])].flatMap((id) => (news.has(id) ? [news.get(id)!] : []))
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
      ...(cited(g).length ? { headlines: cited(g) } : {}), ...(g.aboutIdea !== undefined ? { aboutIdea: g.aboutIdea } : {}),
    })
  }
  // A topic in a format the run does not allow (a joke in a tech niche) is dropped; kept only if nothing else is left.
  const inFormat = o.formats?.length ? out.filter((t) => o.formats!.includes(t.kind)) : out
  const pool = inFormat.length ? inFormat : out
  // A poor fit is only worth showing when nothing fits better.
  const fitting = pool.filter((t) => t.fit !== 'low')
  // With a niche (or channel) the topic that fits it best comes first: a popular off-niche meme must not outrank an on-niche idea
  // just because more channels made it. In no-niche mode "fit" only means easy to make, so popularity decides.
  const byFit = (a: TopicInsight, b: TopicInsight) => (o.mixAi ? 0 : FIT[b.fit] - FIT[a.fit])
  const sorted = (fitting.length ? fitting : pool).sort((a, b) => byFit(a, b) || RANK[b.confidence] - RANK[a.confidence] || Number(!!b.timely) - Number(!!a.timely) || ratio(b) - ratio(a) || perDay(b) - perDay(a))
  if (!o.mixAi) return sorted
  // The pipeline takes topics in this order, so alternating keeps the first 2, 3, 4... close to half AI-made, half real.
  const ai = sorted.filter((t) => t.aiMade), real = sorted.filter((t) => !t.aiMade)
  const mixed: TopicInsight[] = []
  for (let k = 0; k < Math.max(ai.length, real.length); k++) mixed.push(...[ai[k], real[k]].filter((t): t is TopicInsight => !!t))
  return mixed
}
