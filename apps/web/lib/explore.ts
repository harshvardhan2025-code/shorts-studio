import { getYoutubeAccessToken } from '@shorts/accounts'
import { fetchTrends, makeGemini, withExplore, youtubeSource } from '@shorts/explore'
import type { Providers } from '@shorts/providers'
import type { AccountWithProfile } from '@shorts/db'
import { deps, youtubeConfig } from './accounts'

/** Explore (real topics and scripts) for one account, or undefined to keep the sample pipeline. */
export function exploreWrapper(account: AccountWithProfile, done: string[]): ((base: Providers, log: (m: string) => void) => Providers) | undefined {
  const apiKey = process.env.GEMINI_API_KEY
  const cfg = youtubeConfig()
  if (!apiKey || !cfg || process.env.DISCOVERY === 'off' || account.platform !== 'youtube') return undefined
  const p = account.profile
  const language = p.language === 'hi' ? 'hi' : 'en'
  return (base, log) => withExplore(base, {
    profile: { niche: p.niche, audience: p.audience, tone: p.tone || 'friendly', language, keywords: p.keywords, bannedTopics: p.bannedTopics },
    gemini: makeGemini({ apiKey, model: process.env.GEMINI_MODEL || undefined, fallbacks: process.env.GEMINI_FALLBACK_MODELS?.split(',').map((m) => m.trim()).filter(Boolean) }),
    source: youtubeSource({ token: () => getYoutubeAccessToken(deps(cfg), account.id), language }),
    trends: () => fetchTrends('IN'),
    ownChannelId: account.externalId,
    done,
    log,
  })
}
