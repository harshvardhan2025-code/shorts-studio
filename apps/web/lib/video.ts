import { ffmpegAvailable, type Providers } from '@shorts/providers'
import { makePollinations, withBasic } from '@shorts/video'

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
/**
 * Rough cost of one Basic short, used only to check the balance before a run (real spend is recorded per call).
 * With video: about 7 scenes x 6 s x $0.021 plus voice = $1.
 */
export const basicEstimateUsd = () => Number(process.env.BASIC_ESTIMATE_USD ?? (sceneVideoOn() ? 1 : 0.04))
/** Most one short may spend, and most one channel per day. Video shorts cost about 25 times more than picture shorts. */
export const shortCapUsd = () => Number(process.env.MAX_USD_PER_SHORT ?? (sceneVideoOn() ? 2 : 1.2))
export const dailyCapUsd = () => Number(process.env.MAX_USD_PER_DAY ?? (sceneVideoOn() ? 15 : 10))
/** Rough cost of finding topics and writing scripts, per run. */
export const exploreEstimateUsd = () => Number(process.env.EXPLORE_ESTIMATE_USD ?? 0.01)
export const creditMultiplier = () => Number(process.env.CREDIT_MULTIPLIER ?? 1)
