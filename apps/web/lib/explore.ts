import { getYoutubeAccessToken } from '@shorts/accounts'
import { fetchTrends, makeGemini, makePollinationsText, withExplore, youtubeSource } from '@shorts/explore'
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

/** True when runs use real topics and scripts (for a YouTube channel). */
export const exploreOn = () => !!textModel() && !!youtubeConfig() && process.env.DISCOVERY !== 'off'

/** Explore (real topics and scripts) for one account, or undefined to keep the sample pipeline. */
export function exploreWrapper(account: AccountWithProfile, done: string[]): ((base: Providers, log: (m: string) => void) => Providers) | undefined {
  const model = textModel()
  const cfg = youtubeConfig()
  if (!model || !cfg || process.env.DISCOVERY === 'off' || account.platform !== 'youtube') return undefined
  const p = account.profile
  const language = p.language === 'hi' ? 'hi' : 'en'
  return (base, log) => withExplore(base, {
    profile: { niche: p.niche, audience: p.audience, tone: p.tone || 'friendly', language, keywords: p.keywords, bannedTopics: p.bannedTopics },
    gemini: model,
    source: youtubeSource({ token: () => getYoutubeAccessToken(deps(cfg), account.id), language }),
    trends: () => fetchTrends('IN'),
    ownChannelId: account.externalId,
    done,
    log,
  })
}
