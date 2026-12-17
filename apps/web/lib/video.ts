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
  return (base) => withBasic(base, { pollinations, tempo })
}

/** Rough cost of one Basic short, used only to check the balance before a run (real spend is recorded per call). */
export const basicEstimateUsd = () => Number(process.env.BASIC_ESTIMATE_USD ?? 0.03)
/** Rough cost of finding topics and writing scripts, per run. */
export const exploreEstimateUsd = () => Number(process.env.EXPLORE_ESTIMATE_USD ?? 0.01)
export const creditMultiplier = () => Number(process.env.CREDIT_MULTIPLIER ?? 1)
