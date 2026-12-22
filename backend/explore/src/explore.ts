import { AI_TERM } from './ai'
import { rankTopics } from './rank'
import type { Brain, ExploreProfile, ExploreResult, Trend, Video, VideoSource } from './types'

export const LIMITS = { roundOneTerms: 3, roundTwoNames: 2, minViews: 5000, minVideosAfterFloor: 10, maxVideosToModel: 150, risers: 30, samples: 3 }
/** Days the no-keyword "most viewed" sample looks back, each its own search (100 quota units). */
export const POPULAR_WINDOWS = [1, 7, 30]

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

/** Listed first in the report's search terms when the run started from the most viewed Shorts. */
export const POPULAR_TERM = 'Most viewed Shorts in India: 1 day, 1 week, 1 month'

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
  /**
   * Most viewed first; very small videos are ignored when there is enough without them. The last slots go to the
   * fastest risers (views per day) that did not make the cut, so a video from today is not crowded out by a bigger
   * one from last month.
   */
  const candidates = () => {
    const all = [...found.values()].sort((a, b) => b.views - a.views)
    const big = all.filter((v) => v.views >= LIMITS.minViews)
    const pool = big.length >= LIMITS.minVideosAfterFloor ? big : all
    const top = pool.slice(0, LIMITS.maxVideosToModel - LIMITS.risers)
    const perDay = (v: Video) => v.views / Math.max(v.ageDays, 0.25)
    const risers = pool.slice(top.length).sort((a, b) => perDay(b) - perDay(a)).slice(0, LIMITS.risers)
    return [...top, ...risers]
  }

  // No niche: start from the most viewed Shorts of the last days, so the topics follow what is viral (a devotional
  // tune, a meme) and not only what a model guessed to search for. Too few found falls back to the normal search.
  let open = false
  if (i.profile.open && i.source.popular) {
    log('popular')
    // Day, week and month are read separately: a day shows what is rising now, a month what keeps working. A video
    // found in several windows is kept once.
    for (const days of POPULAR_WINDOWS) {
      try {
        for (const v of await i.source.popular(days)) if (v.channelId !== i.ownChannelId) found.set(v.id, v)
      } catch (e) { notes.push(`The most viewed Shorts of the last ${days} day${days > 1 ? 's' : ''} could not be read: ${why(e)}`) }
    }
    open = found.size >= LIMITS.minVideosAfterFloor
    if (!open) notes.push(`Only ${found.size} popular Shorts were found, so the search used the niche text.`)
  }

  log('terms')
  const own = unique(i.profile.keywords)
  // In no-niche mode the model sees what was found and adds terms for other kinds of content popular in India.
  const suggested = own.length >= LIMITS.roundOneTerms ? [] : await i.brain.terms({ ...i.profile, open }, open ? candidates().slice(0, 40).map((v) => v.title) : undefined)
  const terms = unique([...own, ...suggested]).slice(0, LIMITS.roundOneTerms)
  if (!terms.length) terms.push(i.profile.niche)
  // We make AI voice and picture shorts, so videos made the same way are always searched in no-niche mode.
  if (open) terms.push(AI_TERM[i.profile.language])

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
  const grouped = await i.brain.group({ profile: { ...i.profile, open }, videos: videos.map((v) => ({ id: v.id, title: v.title, channel: v.channel, ...(v.ai ? { ai: true } : {}) })), trends, done: i.done })
  const topics = rankTopics(grouped, videos, { banned: i.profile.bannedTopics, trends, done: i.done, mixAi: open })
  if (!topics.length) throw new Error('No suitable topic found in the recent videos. Try other keywords in the profile.')

  log('study')
  const lead = topics.find((t) => t.kind === 'story') ?? topics[0]!
  const samples = lead.evidence.slice(0, LIMITS.samples).map((e) => `https://www.youtube.com/watch?v=${e.videoId}`)
  let pattern: string | null = null
  try { pattern = await i.brain.pattern(samples) } catch (e) { notes.push(`No story pattern, the sample videos could not be studied: ${why(e)}`) }

  return { topics, report: { terms: open ? [POPULAR_TERM, ...terms] : terms, names, videoCount: found.size, topics, pattern, samples, notes } }
}
