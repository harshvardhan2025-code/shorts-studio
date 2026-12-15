import type { ZodType } from 'zod'
import type { Script } from '@shorts/core'

export interface WordTiming { word: string; startS: number; endS: number }
export interface RawTopic {
  title: string; angle: string; hook: string; sources: string[]
  momentum: number; fit: number; saturation: number; freshness: number
}
export interface StockClip { id: string; url: string }

export type LLMTask = 'fill' | 'enrich' | 'script' | 'policy'
export interface LLM {
  json<T>(o: { task: LLMTask; system: string; prompt: string; schema: ZodType<T>; model: 'fast' | 'smart'; attempt?: number }): Promise<{ data: T; usd: number }>
}
export interface TTS { speak(text: string, voiceId: string, lang: 'en' | 'hi'): Promise<{ audio: Uint8Array; words: WordTiming[]; usd: number }> }
export interface StockVideo { search(q: string, o: { orientation: 'portrait'; minSec: number }): Promise<StockClip[]> }
export interface VideoGen { generate(prompt: string, o: { model: string; seconds: number; aspect: '9:16' }): Promise<{ file: Uint8Array; usd: number }> }
/** Trend discovery: YouTube search/stats + trend data + web search behind one call. */
export interface Research { discover(keywords: string[], niche: string, count?: number): Promise<{ topics: RawTopic[]; usd: number }> }
export interface Renderer {
  render(i: { script: Script; voice: Uint8Array; words: WordTiming[]; clips: Uint8Array[] }): Promise<{ file: Uint8Array; thumb: Uint8Array; durationS: number; firstWordAtS: number; usd: number }>
}
export interface Storage { put(key: string, body: Uint8Array): Promise<void> }

export interface Providers {
  llm: LLM; tts: TTS; stock: StockVideo; videoGen: VideoGen; research: Research; renderer: Renderer; storage: Storage
}
