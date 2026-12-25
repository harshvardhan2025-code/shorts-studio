import { AI_TERM } from './ai'
import { formatsFor } from '@shorts/core'
import { rankTopics } from './rank'
import { checkResearch } from './research'
import type { Article, ResearchReport, TopicInsight } from '@shorts/core'
import type { Brain, ExploreProfile, ExploreResult, NewsSource, Researcher, Trend, Video, VideoSource } from './types'

export const LIMITS = { roundOneTerms: 3, roundTwoNames: 2, minViews: 5000, minVideosAfterFloor: 10, maxVideosToModel: 150, risers: 30, samples: 3 }
/** Days the no-keyword "most viewed" sample looks back, each its own search (100 quota units). */
export const POPULAR_WINDOWS = [1, 7, 30]
/** When the normal search finds nothing: the longer window tried last (the normal one is 14 days, in youtube.ts). */
export const WIDE_WINDOW_DAYS = 30
/** Google News for the topic step: days back, headlines per search, headlines in all. */
export const NEWS_LIMITS = { days: 14, perSearch: 8, total: 30 }
/** Shown on the run and sent as a notification when the topics come from researching the idea. */
export const IDEA_NOTICE = 'Nothing trending matched your idea, so the agent researched it on Google News and the web and wrote topics from what it found. They were picked for you.'
/** The same, when trending topics were found but none was about the idea: the idea's topics come first. */
export const IDEA_NOTICE_OFF = 'The trending topics found were not about your idea, so the agent researched it on Google News and the web. Topics about your idea come first and were picked for you.'

export interface ExploreInput {
  profile: ExploreProfile
  brain: Brain
  source: VideoSource
  trends: () => Promise<Trend[]>
  ownChannelId: string
  /** Topic titles already scheduled or published on this account. */
  done: string[]
  log?: (message: string) => void
  /** Google News: dated headlines for the topic step, so topics know what is really in the news. Skipped when missing. */
  news?: NewsSource
  /** Researches the user's idea (a LangGraph agent) when nothing trending matched it. Without it such a run stops. */
  researcher?: Researcher
}

/** Listed first in the report's search terms when the run started from the most viewed Shorts. */
export const POPULAR_TERM = 'Most viewed Shorts in India: 1 day, 1 week, 1 month'

/**
 * True when a title is written mostly in Latin or Devanagari letters, the scripts our English and Hindi shorts are made
 * in. Search with regionCode=IN still returns Japanese, Russian or Tamil videos; their ideas can't be checked or used by
 * the model writing for this audience, so they are dropped. Emoji, digits and hashtags don't count either way.
 */
export function readableTitle(title: string): boolean {
  const letters = title.match(/\p{L}/gu) ?? []
  if (!letters.length) return true
  const ok = letters.filter((c) => /[\p{Script=Latin}\p{Script=Devanagari}]/u.test(c)).length
  return ok / letters.length >= 0.6
}

const why = (e: unknown) => (e instanceof Error ? e.message : String(e))
const unique = (terms: string[]) => [...new Map(terms.map((t) => t.trim()).filter(Boolean).map((t) => [t.toLowerCase(), t])).values()]

/** The Explore pipeline: terms, videos, names, second search, topics, story pattern. See ARCHITECTURE.md. */
export async function explore(i: ExploreInput): Promise<ExploreResult> {
  const log = i.log ?? (() => {})
  const notes: string[] = []
  const found = new Map<string, Video>()
  const search = async (terms: string[], days?: number) => {
    for (const t of terms) for (const v of await i.source.search(t, days)) if (v.channelId !== i.ownChannelId && readableTitle(v.title)) found.set(v.id, v)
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
        for (const v of await i.source.popular(days)) if (v.channelId !== i.ownChannelId && readableTitle(v.title)) found.set(v.id, v)
      } catch (e) { notes.push(`The most viewed Shorts of the last ${days} day${days > 1 ? 's' : ''} could not be read: ${why(e)}`) }
    }
    open = found.size >= LIMITS.minVideosAfterFloor
    if (!open) notes.push(`Only ${found.size} popular Shorts were found, so the search used the niche text.`)
  }

  // Which formats topics may take: from the niche (a tech niche gets news, explainer, review and tips, never jokes).
  const formats = i.profile.formats?.length ? i.profile.formats : formatsFor({ ...i.profile, open })
  const profile = { ...i.profile, open, formats }

  log('terms')
  const own = unique(i.profile.keywords)
  // In no-niche mode the model sees what was found and adds terms for other kinds of content popular in India.
  const suggested = own.length >= LIMITS.roundOneTerms ? [] : await i.brain.terms(profile, open ? candidates().slice(0, 40).map((v) => v.title) : undefined)
  const terms = unique([...own, ...suggested]).slice(0, LIMITS.roundOneTerms)
  if (!terms.length) terms.push(i.profile.niche)
  // We make AI voice and picture shorts, so videos made the same way are always searched in no-niche mode.
  if (open) terms.push(AI_TERM[i.profile.language])

  log('search')
  await search(terms)
  if (!found.size) {
    // Long or very specific terms often find nothing. Try each term's first words, then the niche's own name, then a month back.
    log('widen')
    const short = unique(terms.map((t) => t.split(/\s+/).slice(0, 3).join(' ')))
    const niche = i.profile.niche.split('(')[0]!.trim()
    const tries: [string[], number | undefined][] = [[short, undefined], [niche ? [niche] : [], undefined], [unique([...short, niche]), WIDE_WINDOW_DAYS]]
    for (const [t, days] of tries) {
      if (t.length) await search(t, days)
      if (found.size) { notes.push(`The first searches found nothing, so shorter terms${days ? ` and the last ${days} days` : ''} were used.`); break }
    }
  }
  const idea = i.profile.idea?.trim() ?? ''
  const research = (reason: 'none' | 'offIdea') => researchIdea(i, profile, reason, log)
  if (!found.size) {
    if (idea && i.researcher) return ideaOnly(await research('none'), terms, notes)
    throw new Error(`YouTube had no recent Shorts for: ${terms.join(', ')}. ${idea ? 'Researching your idea needs POLLINATIONS_API_KEY.' : 'Add an idea, or try other keywords.'}`)
  }

  log('names')
  const first = candidates()
  const channelOf = new Map(first.map((v) => [v.id, v.channelId]))
  const names = (await i.brain.names(first.map((v) => ({ id: v.id, title: v.title })), open ? undefined : i.profile.niche))
    .map((n) => ({ name: n.name.trim(), channels: new Set(n.videoIds.map((id) => channelOf.get(id)).filter(Boolean)).size }))
    .filter((n) => n.channels >= 2 && n.name && !terms.some((t) => t.toLowerCase() === n.name.toLowerCase()))
    .sort((a, b) => b.channels - a.channels)
    .slice(0, LIMITS.roundTwoNames)
    .map((n) => n.name)
  if (names.length) { log('search'); await search(names) }

  log('trends')
  let trends: Trend[] = []
  try { trends = await i.trends() } catch (e) { notes.push(`Google Trends was skipped: ${why(e)}`) }

  // What is really in the news, with dates: the topic step uses it to tell current news from old, and topics cite it.
  let headlines: Article[] = []
  if (i.news) {
    const byUrl = new Map<string, Omit<Article, 'id'>>()
    for (const q of unique([...(idea ? [idea.split('\n')[0]!.slice(0, 100)] : []), ...terms.filter((t) => t !== AI_TERM[i.profile.language])])) {
      try { for (const h of (await i.news.search(q, NEWS_LIMITS.days)).slice(0, NEWS_LIMITS.perSearch)) if (!byUrl.has(h.url)) byUrl.set(h.url, h) } catch (e) { notes.push(`Google News for "${q}" failed: ${why(e)}`); break }
    }
    headlines = [...byUrl.values()].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, NEWS_LIMITS.total).map((h, k) => ({ ...h, id: `N${k + 1}` }))
    log(`news::${headlines.length} headline${headlines.length === 1 ? '' : 's'}${headlines[0]?.date ? `, newest ${headlines[0].date}` : ''}`)
  }

  log('group')
  const videos = candidates()
  const grouped = await i.brain.group({
    profile, videos: videos.map((v) => ({ id: v.id, title: v.title, channel: v.channel, ...(v.ai ? { ai: true } : {}) })), trends, done: i.done,
    ...(headlines.length ? { headlines: headlines.map(({ id, title, site, date }) => ({ id, title, site, date })) } : {}),
  })
  let topics = rankTopics(grouped, videos, { banned: i.profile.bannedTopics, trends, done: i.done, mixAi: open, formats, headlines })
  // What the user asked for comes first; the ranking order is kept within each side.
  if (idea) topics = [...topics.filter((t) => t.aboutIdea), ...topics.filter((t) => !t.aboutIdea)]
  let ideaResearch: ResearchReport['ideaResearch']
  if (!topics.length) {
    // Videos were found but none made a topic for this niche and idea: research the idea itself.
    if (idea && i.researcher) return ideaOnly(await research('none'), terms, notes, found.size, headlines.length)
    throw new Error('No suitable topic found in the recent videos. Try other keywords in the profile.')
  }
  if (idea && i.researcher && !topics.some((t) => t.aboutIdea)) {
    // Something is trending, but nothing about what the user asked for: research the idea and put its topics first. If that finds
    // nothing usable, the trending topics are still made, and the run says so.
    try {
      const r = await research('offIdea')
      topics = [...r.topics, ...topics]
      ideaResearch = r.ideaResearch
      notes.push(r.ideaResearch.notice)
    } catch (e) { notes.push(`Your idea was researched, but nothing usable was found (${why(e)}), so these topics are from what is trending.`) }
  }

  log('study')
  // The best topic from trending Shorts, whatever its format: its structure is only given to scripts in the same format (see withExplore).
  const lead = topics.find((t) => t.evidence.length) ?? topics[0]!
  const samples = lead.evidence.slice(0, LIMITS.samples).map((e) => `https://www.youtube.com/watch?v=${e.videoId}`)
  let pattern: string | null = null
  if (samples.length) try { pattern = await i.brain.pattern(samples) } catch (e) { notes.push(`No structure pattern, the sample videos could not be studied: ${why(e)}`) }

  return { topics, report: { terms: open ? [POPULAR_TERM, ...terms] : terms, names, videoCount: found.size, topics, pattern, patternKind: lead.kind, samples, notes, headlines: headlines.length, ...(ideaResearch ? { ideaResearch } : {}) } }
}

/** A run whose topics all come from researching the idea. */
function ideaOnly(r: Awaited<ReturnType<typeof researchIdea>>, terms: string[], notes: string[], videoCount = 0, headlines?: number): ExploreResult {
  notes.push(r.ideaResearch.notice)
  return { topics: r.topics, report: { terms, names: [], videoCount, topics: r.topics, pattern: null, samples: [], notes, ...(headlines !== undefined ? { headlines } : {}), ideaResearch: r.ideaResearch } }
}

/**
 * Nothing trending matched the user's idea: the research agent searches Google News and the web, writes topics that cite its
 * sources, and code checks every fact against those sources (checkResearch). Throws when nothing survives the check.
 */
async function researchIdea(i: ExploreInput, profile: ExploreProfile, reason: 'none' | 'offIdea', log: (m: string) => void): Promise<{ topics: TopicInsight[]; ideaResearch: NonNullable<ResearchReport['ideaResearch']> }> {
  log(`research::${reason === 'none' ? 'No trending Shorts were found for your idea' : 'The trending topics found were not about your idea'}`)
  const out = await i.researcher!.research({ profile, done: i.done, reason, log })
  const checked = checkResearch(out, { banned: i.profile.bannedTopics, done: i.done, formats: profile.formats })
  log(`verify::${checked.kept} fact${checked.kept === 1 ? '' : 's'} kept${checked.dropped ? `, ${checked.dropped} dropped` : ''}, ${checked.topics.length} topic${checked.topics.length === 1 ? '' : 's'}`)
  if (!checked.topics.length) throw new Error(`Nothing trending matched your idea, and the research (${out.sources.length} sources) gave no topic whose facts match its sources. Try a broader idea.`)
  const notice = reason === 'none' ? IDEA_NOTICE : IDEA_NOTICE_OFF
  return { topics: checked.topics, ideaResearch: { reason, queries: out.queries, articles: out.sources.length, notice, latest: checked.latest, checked: { kept: checked.kept, dropped: checked.dropped } } }
}
