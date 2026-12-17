import { rankTopics } from './rank'
import type { Brain, ExploreProfile, ExploreResult, Trend, Video, VideoSource } from './types'

export const LIMITS = { roundOneTerms: 3, roundTwoNames: 2, minViews: 5000, minVideosAfterFloor: 10, maxVideosToModel: 150, samples: 3 }

export interface ExploreInput {
  profile: ExploreProfile
  brain: Brain
  source: VideoSource
  trends: () => Promise<Trend[]>
  ownChannelId: string
  /** Topic titles already scheduled or published on this account. */
  done: string[]
  log?: (message: string) => void
}

const why = (e: unknown) => (e instanceof Error ? e.message : String(e))
const unique = (terms: string[]) => [...new Map(terms.map((t) => t.trim()).filter(Boolean).map((t) => [t.toLowerCase(), t])).values()]

/** The Explore pipeline: terms, videos, names, second search, topics, story pattern. See ARCHITECTURE.md. */
export async function explore(i: ExploreInput): Promise<ExploreResult> {
  const log = i.log ?? (() => {})
  const notes: string[] = []
  const found = new Map<string, Video>()
  const search = async (terms: string[]) => {
    for (const t of terms) for (const v of await i.source.search(t)) if (v.channelId !== i.ownChannelId) found.set(v.id, v)
  }
  /** Most viewed first; very small videos are ignored when there is enough without them. */
  const candidates = () => {
    const all = [...found.values()].sort((a, b) => b.views - a.views)
    const big = all.filter((v) => v.views >= LIMITS.minViews)
    return (big.length >= LIMITS.minVideosAfterFloor ? big : all).slice(0, LIMITS.maxVideosToModel)
  }

  log('terms')
  const own = unique(i.profile.keywords)
  const suggested = own.length >= LIMITS.roundOneTerms ? [] : await i.brain.terms(i.profile)
  const terms = unique([...own, ...suggested]).slice(0, LIMITS.roundOneTerms)
  if (!terms.length) terms.push(i.profile.niche)

  log('search')
  await search(terms)
  if (!found.size) throw new Error(`No recent videos found for: ${terms.join(', ')}. Try other keywords in the profile.`)

  log('names')
  const first = candidates()
  const channelOf = new Map(first.map((v) => [v.id, v.channelId]))
  const names = (await i.brain.names(first.map((v) => ({ id: v.id, title: v.title }))))
    .map((n) => ({ name: n.name.trim(), channels: new Set(n.videoIds.map((id) => channelOf.get(id)).filter(Boolean)).size }))
    .filter((n) => n.channels >= 2 && n.name && !terms.some((t) => t.toLowerCase() === n.name.toLowerCase()))
    .sort((a, b) => b.channels - a.channels)
    .slice(0, LIMITS.roundTwoNames)
    .map((n) => n.name)
  if (names.length) { log('search'); await search(names) }

  log('trends')
  let trends: Trend[] = []
  try { trends = await i.trends() } catch (e) { notes.push(`Google Trends was skipped: ${why(e)}`) }

  log('group')
  const videos = candidates()
  const grouped = await i.brain.group({ profile: i.profile, videos: videos.map((v) => ({ id: v.id, title: v.title, channel: v.channel })), trends, done: i.done })
  const topics = rankTopics(grouped, videos, { banned: i.profile.bannedTopics, trends, done: i.done })
  if (!topics.length) throw new Error('No suitable topic found in the recent videos. Try other keywords in the profile.')

  log('study')
  const lead = topics.find((t) => t.kind === 'story') ?? topics[0]!
  const samples = lead.evidence.slice(0, LIMITS.samples).map((e) => `https://www.youtube.com/watch?v=${e.videoId}`)
  let pattern: string | null = null
  try { pattern = await i.brain.pattern(samples) } catch (e) { notes.push(`No story pattern, the sample videos could not be studied: ${why(e)}`) }

  return { topics, report: { terms, names, videoCount: found.size, topics, pattern, samples, notes } }
}
