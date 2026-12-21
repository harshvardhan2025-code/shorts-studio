/**
 * Models and look of a Basic short. Everything can be overridden from the environment, so moving to better
 * models later is a config change. Defaults: the cheapest models Pollinations Quest credit can pay for
 * (checked 17 Dec 2026; see docs/pollinations.md).
 */
export interface Voice { model: string; voice: string }
export interface BasicConfig {
  voice: { en: Voice; hi: Voice }
  imageModel: string
  /** One generated video clip per scene instead of a picture. Needs a key that may spend paid balance. */
  video: { on: boolean; model: string; style: string; minS: number; maxS: number }
  timingsModel: string
  /** Added to every picture description, so all scenes share one look. */
  style: string
  /** Caption font; must have Devanagari for Hindi. */
  font: string
  width: number
  height: number
  fps: number
  /** Sound effects on cuts and the big moment, and a quiet music bed. Both are made by ffmpeg, at no cost. */
  sound: { sfx: boolean; music: boolean }
  /** Pollinations bills voice by audio token but doesn't say how many: about 25 per second of speech. */
  audioTokensPerSecond: number
}

export function basicConfig(env: Record<string, string | undefined> = process.env): BasicConfig {
  return {
    voice: {
      // zonos3-mini (alloy, its only voice) was the first choice for price; mai-voice-2.1 narrates long passages in one steady voice.
      en: { model: env.VOICE_MODEL_EN || 'microsoft/mai-voice-2.1', voice: env.VOICE_EN || 'en-US-Jasper' },
      // Not mai-voice-2.1-flash: Whisper can't read its Hindi audio, so captions would lose their timings.
      hi: { model: env.VOICE_MODEL_HI || 'microsoft/mai-voice-2.1', voice: env.VOICE_HI || 'hi-IN-Arjun' },
    },
    video: {
      on: env.SCENE_VIDEO !== 'off',
      // Seedance 1.0 Pro Fast: text or start-frame to video, 2-10 s, 720p, $0.021 per second, paid balance only.
      // VIDEO_MAX_S=2 makes every clip 2 s, for testing without spending much.
      model: env.VIDEO_MODEL || 'bytedance/seedance-1-pro-fast',
      style: env.VIDEO_STYLE || 'cinematic, smooth natural motion, soft light, rich colours, vertical 9:16, no text, no subtitles',
      minS: Number(env.VIDEO_MIN_S) || 2,
      maxS: Number(env.VIDEO_MAX_S) || 10,
    },
    imageModel: env.IMAGE_MODEL || 'black-forest-labs/flux.1-schnell',
    timingsModel: env.TIMINGS_MODEL || 'openai/whisper-large-v3',
    style: env.IMAGE_STYLE || 'warm storybook illustration, soft cinematic light, rich colours, vertical 9:16 composition, no text',
    font: env.CAPTION_FONT || (process.platform === 'win32' ? 'Nirmala UI' : 'Noto Sans Devanagari'),
    width: 1080,
    height: 1920,
    fps: 30,
    sound: { sfx: env.SFX !== 'off', music: env.MUSIC !== 'off' },
    audioTokensPerSecond: 25,
  }
}
