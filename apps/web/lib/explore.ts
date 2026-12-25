import { NICHE_BRIEFS } from '@shorts/prompts'
import { getYoutubeAccessToken } from '@shorts/accounts'
import { POLLINATIONS_FALLBACKS, POLLINATIONS_MODEL, fetchTrends, googleNews, langGraphResearcher, langSearch, makeGemini, makePollinationsText, pollinationsChat, withExplore, youtubeSource } from '@shorts/explore'
import type { Providers } from '@shorts/providers'
import type { AccountWithProfile } from '@shorts/db'
import { deps, youtubeConfig } from './accounts'

const list = (v: string | undefined) => v?.split(',').map((m) => m.trim()).filter(Boolean)

/**
 * The text model for topics and scripts: Pollinations when its key is set, else Gemini. LLM_PROVIDER=gemini forces
 * Gemini. Undefined when neither has a key.
 */
function textModel() {
  const pollinations = process.env.POLLINATIONS_API_KEY, gemini = process.env.GEMINI_API_KEY
  if (pollinations && !(process.env.LLM_PROVIDER === 'gemini' && gemini)) {
    return makePollinationsText({ apiKey: pollinations, model: process.env.TEXT_MODEL || undefined, fallbacks: list(process.env.TEXT_FALLBACK_MODELS) })
  }
  return gemini ? makeGemini({ apiKey: gemini, model: process.env.GEMINI_MODEL || undefined, fallbacks: list(process.env.GEMINI_FALLBACK_MODELS) }) : undefined
}

/** Web search for researching the user's idea when nothing trending matched it. Off without LANGSEARCH_API_KEY. */
const web = () => (process.env.LANGSEARCH_API_KEY ? langSearch({ apiKey: process.env.LANGSEARCH_API_KEY }) : undefined)

/**
 * The research agent for an idea nothing trending matched: a LangGraph loop on the Pollinations text models with Google News
 * (no key) and LangSearch web search (when its key is set). Off without POLLINATIONS_API_KEY.
 */
function researcher(language: 'en' | 'hi') {
  const apiKey = process.env.POLLINATIONS_API_KEY
  if (!apiKey) return undefined
  const models = [process.env.TEXT_MODEL || POLLINATIONS_MODEL, ...(list(process.env.TEXT_FALLBACK_MODELS) ?? POLLINATIONS_FALLBACKS)]
  return langGraphResearcher({ chat: pollinationsChat({ apiKey, models }), news: googleNews({ language }), web: web() })
}

/** True when runs use real topics and scripts (for a YouTube channel). */
export const exploreOn = () => !!textModel() && !!youtubeConfig() && process.env.DISCOVERY !== 'off'

/** A test run (no channel) finds topics with a plain YouTube API key, so it needs YOUTUBE_API_KEY as well as a text model. */
export const testExploreOn = () => !!textModel() && !!process.env.YOUTUBE_API_KEY && process.env.DISCOVERY !== 'off'

/** The niches on the Home dialog, said in full (the wording is in `@shorts/prompts`). */
export { NICHE_BRIEFS }
export const nicheBrief = (niche: string) => NICHE_BRIEFS[niche.trim()] ?? niche.trim()

/** Explore for a test run: what is trending today (optionally within a niche), with no channel and no saved profile. */
export function exploreTestWrapper(o: { niche: string; language: 'en' | 'hi'; tone?: string; audience?: string; idea?: string }, done: string[]): ((base: Providers, log: (m: string) => void) => Providers) | undefined {
  const model = textModel()
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!model || !apiKey || process.env.DISCOVERY === 'off') return undefined
  return (base, log) => withExplore(base, {
    // No niche chosen: Explore starts from YouTube's most-popular chart instead of search terms.
    profile: { niche: nicheBrief(o.niche) || 'whatever is popular in India today', audience: o.audience || 'everyone', tone: o.tone || 'friendly', language: o.language, keywords: [], bannedTopics: [], open: !o.niche.trim(), ...(o.idea?.trim() ? { idea: o.idea.trim() } : {}) },
    gemini: model,
    source: youtubeSource({ apiKey, language: o.language }),
    trends: () => fetchTrends('IN'),
    ownChannelId: '',
    done,
    log,
    news: googleNews({ language: o.language }),
    researcher: researcher(o.language),
  })
}

/** Explore (real topics and scripts) for one account, or undefined to keep the sample pipeline. */
export function exploreWrapper(account: AccountWithProfile, done: string[], idea = ''): ((base: Providers, log: (m: string) => void) => Providers) | undefined {
  const model = textModel()
  const cfg = youtubeConfig()
  if (!model || !cfg || process.env.DISCOVERY === 'off' || account.platform !== 'youtube') return undefined
  const p = account.profile
  const language = p.language === 'hi' ? 'hi' : 'en'
  return (base, log) => withExplore(base, {
    profile: { niche: p.niche, audience: p.audience, tone: p.tone || 'friendly', language, keywords: p.keywords, bannedTopics: p.bannedTopics, ...(idea.trim() ? { idea: idea.trim() } : {}) },
    gemini: model,
    source: youtubeSource({ token: () => getYoutubeAccessToken(deps(cfg), account.id), language }),
    trends: () => fetchTrends('IN'),
    ownChannelId: account.externalId,
    done,
    log,
    news: googleNews({ language }),
    researcher: researcher(language),
  })
}
