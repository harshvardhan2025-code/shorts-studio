/**
 * What each paid model costs, and the usage record every paid call returns.
 * 1 credit = $1. Prices are list prices in USD per unit; each usage record keeps the price it was charged at,
 * so history stays right when prices change here.
 */
export type UsageStep = 'discover' | 'script' | 'policy' | 'voice' | 'timings' | 'image' | 'video' | 'render'
export type UsageUnit = 'audio_tokens' | 'images' | 'audio_seconds' | 'input_tokens' | 'output_tokens' | 'video_seconds'

export interface UsageItem {
  id: string
  step: UsageStep
  provider: string
  model: string
  units: number
  unit: UsageUnit
  unitPriceUsd: number
  costUsd: number
}

// Gemini: intro list price through 31 Dec 2026 ($0.75 / $3.75 per 1M tokens; thought tokens bill as output).
// Fallback models are priced the same until we know better (an upper bound for the lite ones).
const GEMINI = { input_tokens: 0.75 / 1e6, output_tokens: 3.75 / 1e6 }

/** Pollinations prices: checked 17 Dec 2026 against gen.pollinations.ai/audio/models and /image/models (1 pollen = $1). */
export const PRICES: Record<string, Partial<Record<UsageUnit, number>>> = {
  'zyphra/zonos3-mini': { audio_tokens: 0.000005 },
  'elevenlabs/eleven-v4': { audio_tokens: 0.00008 },
  'elevenlabs/eleven-v4-turbo': { audio_tokens: 0.00004 },
  'microsoft/mai-voice-2.1-flash': { audio_tokens: 0.00001125 },
  'microsoft/mai-voice-2.1': { audio_tokens: 0.0000165 },
  'openai/tts-1': { audio_tokens: 0.000015 },
  'openai/whisper-large-v3': { audio_seconds: 0.0000453 },
  'black-forest-labs/flux.1-schnell': { images: 0.002 },
  'z-image-turbo': { images: 0.004 },
  // Video: paid balance only (paid_only in /image/models). Per second of clip, 720p, checked 21 Dec 2026.
  'bytedance/seedance-1-pro-fast': { video_seconds: 0.021 },
  'bytedance/seedance-2.0-fast': { video_seconds: 0.07 },
  // Wan 2.2 fast: 480p, always 5 s (VIDEO_MIN_S=5 VIDEO_MAX_S=5).
  'alibaba/wan-2.2-fast': { video_seconds: 0.01 },
  // Text models through Pollinations (free-credit ones), from gen.pollinations.ai/text/models.
  'openai/gpt-6-luna': { input_tokens: 0.075 / 1e6, output_tokens: 0.375 / 1e6 },
  'openai/gpt-5.4-nano': { input_tokens: 0.15 / 1e6, output_tokens: 0.9375 / 1e6 },
  'z-ai/glm-5.3-flash': { input_tokens: 0.1125 / 1e6, output_tokens: 0.375 / 1e6 },
  'gemini-3.8-flash': GEMINI,
  'gemini-3.6-flash': GEMINI,
  'gemini-3.5-flash': GEMINI,
  'gemini-3.5-flash-lite': GEMINI,
  'gemini-3.1-flash-lite': GEMINI,
}

export function usageItem(step: UsageStep, provider: string, model: string, unit: UsageUnit, units: number): UsageItem {
  const unitPriceUsd = PRICES[model]?.[unit] ?? 0
  return { id: crypto.randomUUID(), step, provider, model, units, unit, unitPriceUsd, costUsd: units * unitPriceUsd }
}

export const toMicros = (usd: number): number => Math.round(usd * 1e6)
export const sumUsd = (items: UsageItem[]): number => items.reduce((a, u) => a + u.costUsd, 0)
