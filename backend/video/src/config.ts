import { IMAGE_STYLE, VIDEO_STYLE } from '@shorts/prompts'
/**
 * Models and look of a Basic short. Everything can be overridden from the environment, so moving to better
 * models later is a config change. Defaults: the cheapest models Pollinations Quest credit can pay for
 * (checked 17 Dec 2026; see docs/pollinations.md).
 */
export interface BasicConfig {
  /**
   * Base voice: `zyphra/zonos3-mini` cloning a reference clip from the base catalog (free Quest credit).
   * Premium voice: an ElevenLabs preset from the premium catalog (paid balance). Both are picked per character
   * (backend/video/src/voices.ts). Tokens per second are measured: 22 for the clone model, 13 for ElevenLabs.
   */
  voice: { base: { model: string; tokensPerSecond: number }; premium: { model: string; tokensPerSecond: number } }
  imageModel: string
  /** One generated video clip per scene instead of a picture. Needs a key that may spend paid balance. */
  video: { on: boolean; model: string; style: string; minS: number; maxS: number }
  /** IMAGE_STYLE / VIDEO_STYLE were set in the environment: that look is used for every short, over the writer's `style`. */
  forceStyle: { image: boolean; video: boolean }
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
}

export function basicConfig(env: Record<string, string | undefined> = process.env): BasicConfig {
  return {
    voice: {
      base: { model: env.VOICE_MODEL_BASE || 'zyphra/zonos3-mini', tokensPerSecond: 22 },
      premium: { model: env.VOICE_MODEL_PREMIUM || 'elevenlabs/eleven-v4', tokensPerSecond: 13 },
    },
    video: {
      on: env.SCENE_VIDEO !== 'off',
      // Seedance 1.0 Pro Fast: text or start-frame to video, 2-10 s, 720p, $0.021 per second, paid balance only.
      // VIDEO_MAX_S=2 makes every clip 2 s, for testing without spending much.
      model: env.VIDEO_MODEL || 'bytedance/seedance-1-pro-fast',
      style: env.VIDEO_STYLE || VIDEO_STYLE,
      minS: Number(env.VIDEO_MIN_S) || 2,
      maxS: Number(env.VIDEO_MAX_S) || 10,
    },
    imageModel: env.IMAGE_MODEL || 'black-forest-labs/flux.1-schnell',
    timingsModel: env.TIMINGS_MODEL || 'openai/whisper-large-v3',
    style: env.IMAGE_STYLE || IMAGE_STYLE,
    forceStyle: { image: !!env.IMAGE_STYLE, video: !!env.VIDEO_STYLE },
    font: env.CAPTION_FONT || (process.platform === 'win32' ? 'Nirmala UI' : 'Noto Sans Devanagari'),
    width: 1080,
    height: 1920,
    fps: 30,
    sound: { sfx: env.SFX !== 'off', music: env.MUSIC !== 'off' },
  }
}
