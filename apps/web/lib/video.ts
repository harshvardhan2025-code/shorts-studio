import { ffmpegAvailable, type Providers } from '@shorts/providers'
import { PRICES } from '@shorts/core'
import { basicConfig, makePollinations, withBasic } from '@shorts/video'

/**
 * Basic video (voice + one picture per scene + captions) is on when a Pollinations key is set, MEDIA is not "sample",
 * ffmpeg is installed, and real scripts are being written (Explore on). Otherwise shorts stay placeholder videos, free.
 */
export async function basicWrapper(exploreOn: boolean, tempo?: number): Promise<((base: Providers) => Providers) | undefined> {
  const apiKey = process.env.POLLINATIONS_API_KEY
  if (!apiKey || process.env.MEDIA === 'sample' || !exploreOn) return undefined
  if (!(await ffmpegAvailable())) return undefined
  const pollinations = makePollinations({ apiKey })
  // Video clips are paid-only models, so they use their own key (allowed to spend paid balance). Falls back to the main key.
  const videoKey = process.env.POLLINATIONS_API_KEY_2
  const videoPollinations = videoKey ? makePollinations({ apiKey: videoKey }) : undefined
  return (base) => withBasic(base, { pollinations, videoPollinations, tempo })
}

/** One video clip per scene (Seedance) instead of one picture. Set SCENE_VIDEO=off to go back to pictures. */
export const sceneVideoOn = () => process.env.SCENE_VIDEO !== 'off'
/** Pro (video clips) can be chosen only when a Pollinations key is set and video is not switched off. */
export const proAvailable = () => sceneVideoOn() && !!(process.env.POLLINATIONS_API_KEY_2 || process.env.POLLINATIONS_API_KEY)
/**
 * Rough cost of one Basic short, used only to check the balance before a run (real spend is recorded per call).
 *  */
export const basicEstimateUsd = () => Number(process.env.BASIC_ESTIMATE_USD ?? 0.04)
/**
 * A Pro short is at most 20 s: script and voice (about $0.05) plus about 4 scenes, each a clip of about 5 s kept within
 * VIDEO_MIN_S and VIDEO_MAX_S, at the video model's price per second. About $0.47 for Seedance 1.0 Pro Fast at full
 * length, $0.22 with VIDEO_MAX_S=2. `PRO_ESTIMATE_USD` overrides it.
 */
export function proEstimateUsd(env: Record<string, string | undefined> = process.env): number {
  if (env.PRO_ESTIMATE_USD) return Number(env.PRO_ESTIMATE_USD)
  const v = basicConfig(env).video
  const clipS = Math.min(v.maxS, Math.max(v.minS, 5))
  // An unpriced model is assumed to cost as much as the dearest one we use, so the balance check errs on the safe side.
  const perS = PRICES[v.model]?.video_seconds ?? 0.07
  return +(0.05 + 4 * clipS * perS).toFixed(2)
}
/** Most one short may spend, and most one channel per day. Pro shorts cost about 25 times more than Basic ones. */
export const shortCapUsd = (pro = false) => Number(process.env.MAX_USD_PER_SHORT ?? (pro ? 2 : 1.2))
export const dailyCapUsd = () => Number(process.env.MAX_USD_PER_DAY ?? 15)
/** Rough cost of finding topics and writing scripts, per run. */
export const exploreEstimateUsd = () => Number(process.env.EXPLORE_ESTIMATE_USD ?? 0.01)
export const creditMultiplier = () => Number(process.env.CREDIT_MULTIPLIER ?? 1)
