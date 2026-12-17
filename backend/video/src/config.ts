/**
 * Models and look of a Basic short. Everything can be overridden from the environment, so moving to better
 * models later is a config change. Defaults: the cheapest models Pollinations Quest credit can pay for
 * (checked 17 Dec 2026; see docs/pollinations.md).
 */
export interface Voice { model: string; voice: string }
export interface BasicConfig {
  voice: { en: Voice; hi: Voice }
  imageModel: string
  timingsModel: string
  /** Added to every picture description, so all scenes share one look. */
  style: string
  /** Caption font; must have Devanagari for Hindi. */
  font: string
  width: number
  height: number
  fps: number
  /** Pollinations bills voice by audio token but doesn't say how many: about 25 per second of speech. */
  audioTokensPerSecond: number
}

export function basicConfig(env: Record<string, string | undefined> = process.env): BasicConfig {
  return {
    voice: {
      en: { model: env.VOICE_MODEL_EN || 'zyphra/zonos3-mini', voice: env.VOICE_EN || 'alloy' },
      // Not mai-voice-2.1-flash: Whisper can't read its Hindi audio, so captions would lose their timings.
      hi: { model: env.VOICE_MODEL_HI || 'microsoft/mai-voice-2.1', voice: env.VOICE_HI || 'hi-IN-Arjun' },
    },
    imageModel: env.IMAGE_MODEL || 'black-forest-labs/flux.1-schnell',
    timingsModel: env.TIMINGS_MODEL || 'openai/whisper-large-v3',
    style: env.IMAGE_STYLE || 'warm storybook illustration, soft cinematic light, rich colours, vertical 9:16 composition, no text',
    font: env.CAPTION_FONT || (process.platform === 'win32' ? 'Nirmala UI' : 'Noto Sans Devanagari'),
    width: 1080,
    height: 1920,
    fps: 30,
    audioTokensPerSecond: 25,
  }
}
