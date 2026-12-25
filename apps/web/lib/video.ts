import { captionsAvailable, type Providers } from '@shorts/providers'
import { estimateRun, PRICES, type RunEstimate, type ShortSettings } from '@shorts/core'
import { getVoiceSample, sharedDb } from '@shorts/db'
import { basicConfig, makePollinations, withBasic } from '@shorts/video'

/**
 * Basic video (voice + one picture per scene + captions) is on when a Pollinations key is set, MEDIA is not "sample",
 * ffmpeg is installed, and real scripts are being written (Explore on). Otherwise shorts stay placeholder videos, free.
 */
/** What Basic video adds to the providers, plus the user's voice note when their own voice is on for this run. */
export type MediaWrapper = ((base: Providers) => Providers) & { myVoice?: { where: string } }
type SampleLookup = (uid: string, lang: 'en' | 'hi') => Promise<{ audio: Uint8Array; mime: string; enabled: boolean; useWhere: string } | undefined>

/**
 * `voice`: the user whose saved voice, if it is switched on and was recorded in the run's language, narrates the scenes the
 * script gives it. A voice does not carry over to the other language (it comes out as gibberish), so none is used then.
 * Their sample is read once here; `deps.sample` is for tests.
 */
export async function basicWrapper(exploreOn: boolean, tempo?: number, premiumVoice?: boolean, voice?: { owner: string; language: 'en' | 'hi' }, deps: { sample?: SampleLookup } = {}): Promise<MediaWrapper | undefined> {
  const apiKey = process.env.POLLINATIONS_API_KEY
  if (!apiKey || process.env.MEDIA === 'sample' || !exploreOn) return undefined
  // Captions need an ffmpeg with libass. Without one every short would fail at the last step, after the paid ones, so stop here.
  if (!(await captionsAvailable())) return undefined
  const pollinations = makePollinations({ apiKey })
  // Video clips are paid-only models, so they use their own key (allowed to spend paid balance). Falls back to the main key.
  const videoKey = process.env.POLLINATIONS_API_KEY_2
  const videoPollinations = videoKey ? makePollinations({ apiKey: videoKey }) : undefined
  const sample = voice ? await (deps.sample ?? ((uid, lang) => getVoiceSample(sharedDb(), uid, lang)))(voice.owner, voice.language) : undefined
  const mine = sample?.enabled ? { audio: sample.audio, mime: sample.mime } : undefined
  return Object.assign((base: Providers) => withBasic(base, { pollinations, videoPollinations, tempo, premiumVoice, myVoice: mine }), mine ? { myVoice: { where: sample!.useWhere } } : {})
}

/** Premium voices (ElevenLabs) are paid-only models, so they need the second key, which may spend the paid balance. */
export const premiumVoiceAvailable = () => !!process.env.POLLINATIONS_API_KEY_2
/** What premium voices add to one short: about 40 s of speech at 13 tokens a second and $0.00008 a token, rounded up. */
export const premiumVoiceExtraUsd = () => Number(process.env.PREMIUM_VOICE_EXTRA_USD ?? 0.05)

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

/**
 * What a run will cost and how long it takes, from its settings and which parts are switched on. `explore` is true when
 * topics come from Explore, `media` when shorts are real videos (otherwise they are free placeholders). The balance
 * check before a run, the check before each short and the run dialog all use this.
 */
export function estimateFor(s: Pick<ShortSettings, 'n' | 'pro'> & { premiumVoice?: boolean }, on: { explore: boolean; media: boolean }): RunEstimate {
  const extra = on.media && s.premiumVoice ? premiumVoiceExtraUsd() : 0
  return estimateRun(s, {
    exploreUsd: on.explore ? exploreEstimateUsd() : 0,
    basicUsd: on.media ? basicEstimateUsd() + extra : 0,
    proUsd: on.media ? proEstimateUsd() + extra : 0,
    proAvailable: on.media && proAvailable(),
  })
}

/** How many voices, clips and pictures one short makes at the same time. `VOICE_CONCURRENCY`, `CLIP_CONCURRENCY`, `IMAGE_CONCURRENCY`; 1 means one at a time. */
export function concurrency(env: Record<string, string | undefined> = process.env): { voice?: number; clips?: number; images?: number } {
  const n = (v: string | undefined) => { const x = Math.trunc(Number(v)); return Number.isFinite(x) && x >= 1 && x <= 8 ? x : undefined }
  return { voice: n(env.VOICE_CONCURRENCY), clips: n(env.CLIP_CONCURRENCY), images: n(env.IMAGE_CONCURRENCY) }
}
